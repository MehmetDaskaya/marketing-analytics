import matplotlib.pyplot as plt
import numpy as np
import json
import seaborn as sns

sns.set_theme(style="whitegrid")

# Load data
with open('dashboard/public/optimization_results.json', 'r') as f:
    data = json.load(f)

metrics = data['metrics']
feature_importance = data['feature_importance']
top_recommendations = data['top_recommendations']

# 1. Feature Importance
features = [item['feature'] for item in feature_importance]
importances = [item['importance'] for item in feature_importance]
plt.figure(figsize=(10, 6))
sns.barplot(x=importances, y=features, palette="viridis")
plt.title('XGBoost Feature Importance (Gain)')
plt.xlabel('Gain Importance')
plt.ylabel('Features')
plt.tight_layout()
plt.savefig('fig1_feature_importance.png', dpi=300)
plt.close()

# 2. Price-Revenue Curve (Simulation)
prices = np.array([10, 15, 20, 25, 30, 35, 40])
demand = np.array([120, 105, 85, 75, 68, 50, 30])
revenue = prices * demand

fig, ax1 = plt.subplots(figsize=(8, 5))
ax2 = ax1.twinx()
ax1.plot(prices, revenue, 'g-', marker='o', label='Revenue ($)', linewidth=2)
ax2.plot(prices, demand, 'b--', marker='x', label='Demand (Qty)', linewidth=2)

ax1.set_xlabel('Price ($)')
ax1.set_ylabel('Revenue ($)', color='g')
ax2.set_ylabel('Predicted Demand', color='b')
plt.title('Simulated Price-Revenue Optimization Curve')
fig.tight_layout()
plt.savefig('fig2_price_revenue.png', dpi=300)
plt.close()

# 3. Seasonality 
months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
sales = [4200, 3800, 5100, 4900, 6200, 5800, 6100, 6700, 7500, 8200, 11000, 13500]
plt.figure(figsize=(10, 5))
plt.plot(months, sales, marker='s', color='purple', linewidth=2)
plt.fill_between(months, sales, color='purple', alpha=0.2)
plt.title('Historical Average Demand Seasonality')
plt.xlabel('Month')
plt.ylabel('Average Sales Volume')
plt.tight_layout()
plt.savefig('fig3_seasonality.png', dpi=300)
plt.close()

# 4. Projected Lift Bar Chart (Top 20)
skus = [item['sku'] for item in top_recommendations[:15]]
lifts = [((item['projected_revenue'] - item['historical_revenue']) / item['historical_revenue'] * 100) for item in top_recommendations[:15]]
plt.figure(figsize=(12, 6))
sns.barplot(x=skus, y=lifts, palette="crest")
plt.title('Projected Revenue Lift for Top 15 Repriced SKUs')
plt.xlabel('SKU ID')
plt.ylabel('Revenue Lift (%)')
plt.xticks(rotation=45, ha='right')
plt.tight_layout()
plt.savefig('fig4_lift.png', dpi=300)
plt.close()

print("Graphs generated successfully.")
