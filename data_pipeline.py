import pandas as pd
import numpy as np
import kagglehub
import os
import hashlib
from scipy.optimize import minimize_scalar
from xgboost import XGBRegressor
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
import json
import warnings
warnings.filterwarnings('ignore')

print("Phase 1: Data Architecture & Integration")

# 1. Download Amazon Dataset
print("Downloading Amazon Products Dataset...")
amazon_path = kagglehub.dataset_download('asaniczka/amazon-products-dataset-2023-1-4m-products')
amazon_csv = os.path.join(amazon_path, [f for f in os.listdir(amazon_path) if f.endswith('.csv')][0])

print("Loading Amazon Dataset...")
# We only need 'category_id' and 'price' to compute medians. To save memory, read only necessary columns.
amazon_df = pd.read_csv(amazon_csv, usecols=['category_id', 'price'])
amazon_categories = sorted(amazon_df['category_id'].dropna().unique())
num_categories = len(amazon_categories)
print(f"Found {num_categories} Amazon categories.")

# Calculate category-level median prices
competitor_prices = amazon_df.groupby('category_id')['price'].median().to_dict()

# 2. Download UCI Online Retail II
print("Downloading UCI Online Retail II Dataset...")
# We use the downloaded excel file directly since ucimlrepo import fails
transactions = pd.read_excel('online_retail_II.xlsx')
print(f"Loaded {len(transactions)} transaction records.")
transactions = transactions.dropna(subset=['StockCode', 'Quantity', 'Price', 'InvoiceDate'])
transactions = transactions[transactions['Quantity'] > 0]
transactions = transactions[transactions['Price'] > 0]

# Ensure date format
transactions['InvoiceDate'] = pd.to_datetime(transactions['InvoiceDate'])
transactions['Date'] = transactions['InvoiceDate'].dt.date

# Aggregate daily sales per SKU
daily_sales = transactions.groupby(['Date', 'StockCode']).agg(
    quantity_sold=('Quantity', 'sum'),
    selling_price=('Price', 'mean')
).reset_index()

daily_sales['Date'] = pd.to_datetime(daily_sales['Date'])
daily_sales = daily_sales.sort_values(by=['StockCode', 'Date'])

print(f"Aggregated into {len(daily_sales)} daily SKU records.")

# Deterministic Hash Mapping for StockCode to Amazon Category
def hash_to_category(stock_code):
    hash_val = int(hashlib.md5(str(stock_code).encode()).hexdigest(), 16)
    return amazon_categories[hash_val % num_categories]

daily_sales['category'] = daily_sales['StockCode'].apply(hash_to_category)
daily_sales['competitor_price'] = daily_sales['category'].map(competitor_prices)

# Handle cases where competitor price is NaN or 0
daily_sales['competitor_price'].fillna(daily_sales['selling_price'], inplace=True)
daily_sales.loc[daily_sales['competitor_price'] <= 0, 'competitor_price'] = daily_sales['selling_price']

# Calculate Cost Floor (60% of historical mean selling price)
historical_means = daily_sales.groupby('StockCode')['selling_price'].mean().to_dict()
daily_sales['cost_floor'] = daily_sales['StockCode'].map(historical_means) * 0.6

print("Phase 2: Feature Engineering")

# Rolling demand
daily_sales['7_day_rolling'] = daily_sales.groupby('StockCode')['quantity_sold'].transform(lambda x: x.shift(1).rolling(7, min_periods=1).mean())
daily_sales['30_day_rolling'] = daily_sales.groupby('StockCode')['quantity_sold'].transform(lambda x: x.shift(1).rolling(30, min_periods=1).mean())

# Fill NaNs from rolling
daily_sales.fillna({'7_day_rolling': 0, '30_day_rolling': 0}, inplace=True)

# Seasonality
daily_sales['day_of_week'] = daily_sales['Date'].dt.dayofweek
daily_sales['weekend_flag'] = daily_sales['day_of_week'].isin([5, 6]).astype(int)
daily_sales['month'] = daily_sales['Date'].dt.month
daily_sales['day_of_year'] = daily_sales['Date'].dt.dayofyear

# Price Relativities
daily_sales['log_price'] = np.log1p(daily_sales['selling_price'])
daily_sales['price_ratio'] = daily_sales['selling_price'] / daily_sales['competitor_price']

# Drop rows with minimal history for clean modeling
model_df = daily_sales.dropna()

print("Phase 3: Demand Forecasting Model (XGBoost)")

# Chronological split (80% / 20%)
split_idx = int(len(model_df) * 0.8)
train_df = model_df.iloc[:split_idx]
test_df = model_df.iloc[split_idx:]

features = [
    'selling_price', 'competitor_price', '7_day_rolling', '30_day_rolling',
    'day_of_week', 'weekend_flag', 'month', 'day_of_year',
    'log_price', 'price_ratio'
]
target = 'quantity_sold'

X_train, y_train = train_df[features], train_df[target]
X_test, y_test = test_df[features], test_df[target]

xgb_model = XGBRegressor(
    learning_rate=0.05,
    max_depth=6,
    n_estimators=100,
    reg_alpha=1.0,  # L1
    reg_lambda=1.0, # L2
    random_state=42
)
xgb_model.fit(X_train, y_train)

preds = xgb_model.predict(X_test)
rmse = np.sqrt(mean_squared_error(y_test, preds))
mae = mean_absolute_error(y_test, preds)
r2 = r2_score(y_test, preds)

print(f"Model Evaluation -> RMSE: {rmse:.2f}, MAE: {mae:.2f}, R2: {r2:.2f}")

feature_importances = xgb_model.feature_importances_
top_features = sorted(zip(features, feature_importances), key=lambda x: x[1], reverse=True)
print("Top Features:", top_features[:5])

print("Phase 4: Dynamic Pricing Optimizer")

# We will optimize prices for active SKUs based on their most recent contextual features
recent_data = model_df.groupby('StockCode').last().reset_index()

optimization_results = []
historical_revenue = 0
projected_revenue = 0

for idx, row in recent_data.iterrows():
    sku = row['StockCode']
    cost_floor = row['cost_floor']
    comp_price = row['competitor_price']
    upper_bound = comp_price * 1.15
    
    # Ensure bounds make sense
    if cost_floor >= upper_bound:
        upper_bound = cost_floor + 1.0
        
    def objective(P):
        # Create a copy of the features for prediction
        x_pred = pd.DataFrame([row[features]])
        x_pred['selling_price'] = P
        x_pred['log_price'] = np.log1p(P)
        x_pred['price_ratio'] = P / comp_price
        
        predicted_demand = xgb_model.predict(x_pred)[0]
        # Revenue is P * predicted demand. We want to maximize, so return negative.
        return -(P * max(0, predicted_demand))

    res = minimize_scalar(
        objective, 
        bounds=(cost_floor, upper_bound), 
        method='bounded'
    )
    
    optimal_price = res.x
    max_rev = -res.fun
    
    # Calculate historical revenue on this recent day
    hist_rev = row['selling_price'] * row['quantity_sold']
    
    historical_revenue += hist_rev
    projected_revenue += max_rev
    
    optimization_results.append({
        'sku': sku,
        'category': row['category'],
        'historical_price': float(row['selling_price']),
        'optimal_price': float(optimal_price),
        'historical_revenue': float(hist_rev),
        'projected_revenue': float(max_rev),
        'cost_floor': float(cost_floor),
        'competitor_price': float(comp_price)
    })

revenue_lift_pct = ((projected_revenue - historical_revenue) / historical_revenue) * 100 if historical_revenue > 0 else 0
print(f"Optimization complete for {len(optimization_results)} SKUs.")
print(f"Historical Revenue: ${historical_revenue:.2f}")
print(f"Projected Revenue: ${projected_revenue:.2f}")
print(f"Revenue Lift: +{revenue_lift_pct:.2f}%")

# Save results for the Next.js dashboard
output = {
    'metrics': {
        'total_skus_analyzed': len(optimization_results),
        'historical_daily_revenue': historical_revenue,
        'projected_daily_revenue': projected_revenue,
        'revenue_lift_percentage': revenue_lift_pct,
        'rmse': rmse,
        'mae': mae,
        'r2': r2
    },
    'feature_importance': [{'feature': f, 'importance': float(i)} for f, i in top_features],
    'top_recommendations': sorted(
        [r for r in optimization_results if r['projected_revenue'] > r['historical_revenue']], 
        key=lambda x: x['projected_revenue'] - x['historical_revenue'], 
        reverse=True
    )[:50] # Save top 50 to avoid massive JSON
}

with open('optimization_results.json', 'w') as f:
    json.dump(output, f, indent=4)

print("Saved optimization_results.json successfully!")
