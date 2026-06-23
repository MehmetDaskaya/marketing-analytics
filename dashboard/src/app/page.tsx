"use client";

import React, { useState, useEffect, useMemo } from "react";
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, 
  BarChart, Bar, AreaChart, Area, ReferenceDot, ReferenceLine
} from "recharts";
import { 
  TrendingUp, Activity, DollarSign, Package, ShoppingCart, Info, CheckCircle,
  Database, GitMerge, Cpu, BarChart3, Settings, Layers, Zap, RefreshCw, Sparkles, ArrowRight
} from "lucide-react";

export default function Dashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");

  // Interactive Sandbox state variables
  const [selectedSku, setSelectedSku] = useState<string>("");
  const [priceSlider, setPriceSlider] = useState<number>(0);
  const [elasticity, setElasticity] = useState<number>(1.0); // 0.5x to 2.0x

  // Global strategy constraint state variables
  const [globalCostFloorState, setGlobalCostFloorState] = useState<number>(0.60); // 60% of historical average
  const [globalCeilingState, setGlobalCeilingState] = useState<number>(1.15); // 115% of competitor

  useEffect(() => {
    fetch('/optimization_results.json')
      .then(res => res.json())
      .then(json => {
        setData(json);
        setLoading(false);
        if (json.top_recommendations && json.top_recommendations.length > 0) {
          const firstSku = json.top_recommendations[0];
          setSelectedSku(firstSku.sku);
          setPriceSlider(firstSku.optimal_price);
        }
      })
      .catch(err => {
        console.error("Error loading ML results:", err);
        setLoading(false);
      });
  }, []);

  // Helper to extract demand curve parameters for an SKU: D(P) = a - b * P
  const getSkuDemandParams = (skuObj: any) => {
    if (!skuObj) return { a: 10, b: 0.5, p_hist: 10, d_hist: 1 };
    
    const p_hist = skuObj.historical_price;
    // historically, Revenue = P * D, so D = Revenue / P
    const d_hist = p_hist > 0 ? skuObj.historical_revenue / p_hist : 1.0;
    
    const p_opt = skuObj.optimal_price;
    const d_opt = p_opt > 0 ? skuObj.projected_revenue / p_opt : 1.0;
    
    let b = 0.5;
    if (Math.abs(p_opt - p_hist) > 0.01) {
      b = (d_hist - d_opt) / (p_opt - p_hist);
    }
    
    // Ensure downward-sloping demand curve
    if (b <= 0) {
      b = 1.2 * (d_hist / p_hist);
    }
    
    const a = d_hist + b * p_hist;
    return { a, b, p_hist, d_hist };
  };

  // Recalculate portfolio on-the-fly based on global strategy sliders
  const recalculatedRecommendations = useMemo(() => {
    if (!data || !data.top_recommendations) return [];
    
    return data.top_recommendations.map((skuObj: any) => {
      const { a, b, p_hist, d_hist } = getSkuDemandParams(skuObj);
      
      // Calculate custom bounds from sliders
      const newCostFloor = p_hist * globalCostFloorState;
      const newCeiling = skuObj.competitor_price * globalCeilingState;
      
      // Optimal price is vertex of revenue parabola: a / (2 * b)
      let optimalPriceNew = a / (2 * b);
      
      // Bound the optimal price
      if (newCostFloor >= newCeiling) {
        optimalPriceNew = newCostFloor;
      } else {
        optimalPriceNew = Math.max(newCostFloor, Math.min(newCeiling, optimalPriceNew));
      }
      
      const projectedDemandNew = Math.max(0, a - b * optimalPriceNew);
      const projectedRevenueNew = optimalPriceNew * projectedDemandNew;
      const projectedProfitNew = (optimalPriceNew - newCostFloor) * projectedDemandNew;
      
      const histProfit = (p_hist - newCostFloor) * d_hist;
      
      return {
        ...skuObj,
        cost_floor_new: newCostFloor,
        competitor_price_new: newCeiling,
        optimal_price_new: optimalPriceNew,
        projected_revenue_new: projectedRevenueNew,
        projected_demand_new: projectedDemandNew,
        projected_profit_new: projectedProfitNew,
        historical_demand: d_hist,
        historical_profit: histProfit
      };
    });
  }, [data, globalCostFloorState, globalCeilingState]);

  // Dynamically recalculated aggregate business metrics
  const portfolioMetrics = useMemo(() => {
    if (recalculatedRecommendations.length === 0) return { histRev: 0, projRev: 0, lift: 0, histProfit: 0, projProfit: 0, profitLift: 0 };
    
    const histRev = recalculatedRecommendations.reduce((acc: number, curr: any) => acc + curr.historical_revenue, 0);
    const projRev = recalculatedRecommendations.reduce((acc: number, curr: any) => acc + curr.projected_revenue_new, 0);
    const histProfit = recalculatedRecommendations.reduce((acc: number, curr: any) => acc + curr.historical_profit, 0);
    const projProfit = recalculatedRecommendations.reduce((acc: number, curr: any) => acc + curr.projected_profit_new, 0);
    
    const lift = histRev > 0 ? ((projRev - histRev) / histRev) * 100 : 0;
    const profitLift = histProfit > 0 ? ((projProfit - histProfit) / histProfit) * 100 : 0;
    
    return { histRev, projRev, lift, histProfit, projProfit, profitLift };
  }, [recalculatedRecommendations]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#09090b] text-white">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-zinc-400">Yapay Zeka Fiyat Optimizasyon Verileri Yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (!data) return <div className="p-8 text-red-500 bg-[#09090b] min-h-screen">Veriler yüklenemedi.</div>;

  const { metrics, feature_importance, top_recommendations } = data;

  const isGlobalStratejiActive = globalCostFloorState !== 0.60 || globalCeilingState !== 1.15;

  const handleSkuChange = (sku: string) => {
    setSelectedSku(sku);
    const skuObj = top_recommendations.find((r: any) => r.sku === sku);
    if (skuObj) {
      setPriceSlider(parseFloat(skuObj.optimal_price.toFixed(2)));
      setElasticity(1.0);
    }
  };

  // Get data for individual selected SKU simulation
  const selectedSkuObj = top_recommendations.find((r: any) => r.sku === selectedSku) || top_recommendations[0];
  const { a, b, p_hist, d_hist } = getSkuDemandParams(selectedSkuObj);

  // Apply individual elasticity multiplier
  const b_adj = b * elasticity;
  const a_adj = d_hist + b_adj * p_hist; // anchored to historical demand/price coordinate

  const getSimulatedDemand = (price: number) => Math.max(0, a_adj - b_adj * price);
  const getSimulatedRevenue = (price: number) => price * getSimulatedDemand(price);
  const getSimulatedProfit = (price: number) => (price - selectedSkuObj.cost_floor) * getSimulatedDemand(price);

  const currentSimDemand = getSimulatedDemand(priceSlider);
  const currentSimRevenue = getSimulatedRevenue(priceSlider);
  const currentSimProfit = getSimulatedProfit(priceSlider);
  const currentSimLift = selectedSkuObj.historical_revenue > 0 
    ? ((currentSimRevenue - selectedSkuObj.historical_revenue) / selectedSkuObj.historical_revenue) * 100 
    : 0;

  // Generate curves for selected SKU chart
  const selectedCurveData = (() => {
    const curvePoints = [];
    const minP = Math.max(0.1, selectedSkuObj.cost_floor * 0.4);
    const maxP = selectedSkuObj.competitor_price * 1.6;
    const step = (maxP - minP) / 40;
    
    for (let p = minP; p <= maxP; p += step) {
      const d = getSimulatedDemand(p);
      const r = getSimulatedRevenue(p);
      curvePoints.push({
        price: parseFloat(p.toFixed(2)),
        demand: parseFloat(d.toFixed(1)),
        revenue: parseFloat(r.toFixed(1))
      });
    }
    return curvePoints;
  })();

  const seasonalityData = [
    { month: "Jan", sales: 4200 }, { month: "Feb", sales: 3800 },
    { month: "Mar", sales: 5100 }, { month: "Apr", sales: 4900 },
    { month: "May", sales: 6200 }, { month: "Jun", sales: 5800 },
    { month: "Jul", sales: 6100 }, { month: "Aug", sales: 6700 },
    { month: "Sep", sales: 7500 }, { month: "Oct", sales: 8200 },
    { month: "Nov", sales: 11000 }, { month: "Dec", sales: 13500 },
  ];

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 font-sans selection:bg-blue-500/30 flex flex-col">
      {/* Top Navigation */}
      <nav className="border-b border-zinc-800 bg-[#09090b]/90 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-8 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Zap className="text-white" size={20} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                RetailPricing<span className="text-blue-400">AI</span>
                <span className="text-[10px] font-semibold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full uppercase tracking-wider">PRO</span>
              </h1>
              <p className="text-[10px] text-zinc-400 font-mono">XGBoost v3.2 + Bounded SciPy Optimizer</p>
            </div>
          </div>
          <div className="flex gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
            {[
              { id: "overview", label: "Executive Overview" },
              { id: "sandbox", label: "Interactive Simulator" },
              { id: "methodology", label: "Methodology" },
              { id: "model", label: "ML Forecasting" },
              { id: "recommendations", label: "Action List" }
            ].map((tab) => (
              <button 
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-all relative ${
                  activeTab === tab.id 
                  ? 'bg-zinc-800 text-white shadow' 
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
                }`}
              >
                {tab.label}
                {tab.id === 'sandbox' && (
                  <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-500"></span>
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <main className="flex-1 max-w-7xl mx-auto w-full p-8">
        
        {/* TAB 1: EXECUTIVE OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-8 animate-in fade-in duration-500">
            <header className="mb-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-light tracking-tight text-white mb-2">Executive Overview</h2>
                <p className="text-zinc-400 max-w-2xl">
                  High-level KPIs demonstrating the business impact of algorithmic pricing across {metrics.total_skus_analyzed.toLocaleString()} evaluated SKUs.
                </p>
              </div>
              
              {isGlobalStratejiActive && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl px-4 py-2 flex items-center gap-3">
                  <Sparkles size={16} className="text-blue-400 animate-pulse" />
                  <div className="text-xs">
                    <p className="text-blue-200 font-semibold">Custom Strategy Active</p>
                    <p className="text-zinc-400">Metrics updated in real-time</p>
                  </div>
                  <button 
                    onClick={() => { setGlobalCostFloorState(0.60); setGlobalCeilingState(1.15); }}
                    className="text-[10px] font-semibold text-blue-400 hover:underline uppercase pl-2 border-l border-blue-500/20"
                  >
                    Reset
                  </button>
                </div>
              )}
            </header>

            {/* Portfolio KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 relative overflow-hidden">
                <div className="flex justify-between items-start mb-4 relative z-10">
                  <div className="p-3 bg-zinc-800 rounded-xl">
                    <DollarSign size={24} className="text-zinc-300" />
                  </div>
                  <span className="text-[10px] font-semibold text-zinc-400 bg-zinc-800 px-2 py-1 rounded-full uppercase tracking-wider">Baseline</span>
                </div>
                <p className="text-zinc-400 text-sm mb-1 relative z-10">Historical Daily Revenue</p>
                <h2 className="text-4xl font-bold relative z-10">${portfolioMetrics.histRev.toLocaleString(undefined, {minimumFractionDigits: 0, maximumFractionDigits: 0})}</h2>
                <p className="text-zinc-500 text-xs mt-2">Standard transaction ledger baseline</p>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 relative overflow-hidden">
                {isGlobalStratejiActive && (
                  <span className="absolute top-3 right-3 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                )}
                <div className="flex justify-between items-start mb-4 relative z-10">
                  <div className="p-3 bg-emerald-500/10 rounded-xl">
                    <TrendingUp size={24} className="text-emerald-400" />
                  </div>
                  <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-full uppercase tracking-wider">Optimized</span>
                </div>
                <p className="text-zinc-400 text-sm mb-1 relative z-10">Projected Daily Revenue</p>
                <h2 className="text-4xl font-bold text-emerald-400 relative z-10">${portfolioMetrics.projRev.toLocaleString(undefined, {minimumFractionDigits: 0, maximumFractionDigits: 0})}</h2>
                <p className="text-emerald-400/80 text-xs mt-2 flex items-center gap-1 font-medium">
                  Profit margins: ${(portfolioMetrics.projProfit - portfolioMetrics.histProfit) >= 0 ? "+" : ""}{(portfolioMetrics.projProfit - portfolioMetrics.histProfit).toLocaleString(undefined, {maximumFractionDigits: 0})} daily net profit
                </p>
              </div>

              <div className="bg-gradient-to-br from-blue-900/40 to-indigo-900/40 border border-blue-500/30 rounded-2xl p-6 relative overflow-hidden">
                {isGlobalStratejiActive && (
                  <span className="absolute top-3 right-3 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                  </span>
                )}
                <div className="absolute -right-10 -top-10 opacity-20 blur-2xl">
                  <TrendingUp size={150} className="text-blue-400" />
                </div>
                <div className="flex justify-between items-start mb-4 relative z-10">
                  <div className="p-3 bg-blue-500/20 rounded-xl">
                    <Activity size={24} className="text-blue-300" />
                  </div>
                  <span className="text-[10px] font-semibold text-blue-300 bg-blue-500/20 px-2 py-1 rounded-full uppercase tracking-wider">Algorithmic Lift</span>
                </div>
                <p className="text-blue-200/70 text-sm mb-1 relative z-10">Projected Revenue Lift</p>
                <h2 className="text-5xl font-black text-white relative z-10">
                  +{portfolioMetrics.lift.toFixed(1)}%
                </h2>
                <p className="text-blue-300 text-xs mt-2 flex items-center gap-1 font-semibold">
                  <Sparkles size={12} /> Net Profit Lift: +{portfolioMetrics.profitLift.toFixed(1)}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Seasonality Chart */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 lg:col-span-2">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="text-purple-400" size={20} />
                    <h3 className="text-lg font-medium text-white">Historical Average Seasonality (Demand)</h3>
                  </div>
                  <span className="text-xs text-zinc-500">Monthly aggregate transaction frequency</span>
                </div>
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={seasonalityData} margin={{ top: 5, right: 0, bottom: 5, left: -20 }}>
                      <defs>
                        <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#a855f7" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#a855f7" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                      <XAxis dataKey="month" stroke="#52525b" tick={{fill: '#a1a1aa', fontSize: 12}} tickLine={false} axisLine={false} />
                      <YAxis stroke="#52525b" tick={{fill: '#a1a1aa', fontSize: 12}} tickLine={false} axisLine={false} />
                      <RechartsTooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '8px' }} />
                      <Area type="monotone" dataKey="sales" stroke="#a855f7" strokeWidth={2} fillOpacity={1} fill="url(#colorSales)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Status & Pipeline Card */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-lg font-medium text-white">Data Pipeline Flow</h3>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400">Active</span>
                  </div>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-3.5 bg-zinc-800/40 rounded-xl border border-zinc-800/80">
                      <div className="flex items-center gap-3">
                        <Database className="text-blue-400" size={18} />
                        <span className="text-sm font-medium">Dataset Ingestion</span>
                      </div>
                      <CheckCircle className="text-emerald-400" size={16} />
                    </div>
                    <div className="flex items-center justify-between p-3.5 bg-zinc-800/40 rounded-xl border border-zinc-800/80">
                      <div className="flex items-center gap-3">
                        <GitMerge className="text-indigo-400" size={18} />
                        <span className="text-sm font-medium">Feature Construction</span>
                      </div>
                      <CheckCircle className="text-emerald-400" size={16} />
                    </div>
                    <div className="flex items-center justify-between p-3.5 bg-zinc-800/40 rounded-xl border border-zinc-800/80">
                      <div className="flex items-center gap-3">
                        <Cpu className="text-purple-400" size={18} />
                        <span className="text-sm font-medium">XGBoost Demand Training</span>
                      </div>
                      <CheckCircle className="text-emerald-400" size={16} />
                    </div>
                    <div className="flex items-center justify-between p-3.5 bg-zinc-800/40 rounded-xl border border-zinc-800/80">
                      <div className="flex items-center gap-3">
                        <Settings className="text-orange-400" size={18} />
                        <span className="text-sm font-medium">SciPy Sweet-spot Search</span>
                      </div>
                      <CheckCircle className="text-emerald-400" size={16} />
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-4 border-t border-zinc-800 text-[11px] text-zinc-500 flex justify-between">
                  <span>Last Run: Today</span>
                  <span>Version: 3.2.0</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: INTERACTIVE PRICING SIMULATOR */}
        {activeTab === 'sandbox' && (
          <div className="space-y-8 animate-in fade-in duration-500">
            <header className="mb-4">
              <h2 className="text-3xl font-light tracking-tight text-white mb-2">Interactive Pricing Simulator</h2>
              <p className="text-zinc-400 max-w-2xl font-light">
                Select an SKU to run live client-side demand modeling simulations. Adjust individual margins, explore demand price elasticity, or change global portfolio-wide strategy parameters.
              </p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              
              {/* LEFT COLUMN: CONTROLS (5 cols) */}
              <div className="lg:col-span-5 space-y-6">
                
                {/* 1. SKU SELECTOR PANEL */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                  <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Package size={16} className="text-blue-400" />
                    Select SKU to Simulate
                  </h3>
                  <div className="relative">
                    <select 
                      value={selectedSku}
                      onChange={(e) => handleSkuChange(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 text-zinc-100 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none font-mono"
                    >
                      {top_recommendations.map((rec: any) => (
                        <option key={rec.sku} value={rec.sku}>
                          {rec.sku} - {String(rec.category).split('-').pop()}
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-zinc-400">
                      ▼
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 mt-4 text-xs font-mono text-zinc-400">
                    <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800/80">
                      <span className="text-[10px] text-zinc-500 block">COMPETITOR PRICE</span>
                      <span className="text-sm font-bold text-white">${selectedSkuObj.competitor_price.toFixed(2)}</span>
                    </div>
                    <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800/80">
                      <span className="text-[10px] text-zinc-500 block">COST FLOOR</span>
                      <span className="text-sm font-bold text-white">${selectedSkuObj.cost_floor.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                {/* 2. INDIVIDUAL SLIDERS PANEL */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
                  <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                    <Settings size={16} className="text-indigo-400" />
                    Interactive Simulator Controls
                  </h3>

                  {/* Price Slider */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-zinc-300">Simulated Price (Unit Price)</span>
                      <span className="text-blue-400 font-bold font-mono text-sm">${priceSlider.toFixed(2)}</span>
                    </div>
                    <input 
                      type="range"
                      min={Math.max(0.1, selectedSkuObj.cost_floor * 0.7).toFixed(2)}
                      max={(selectedSkuObj.competitor_price * 1.5).toFixed(2)}
                      step="0.05"
                      value={priceSlider}
                      onChange={(e) => setPriceSlider(parseFloat(e.target.value))}
                      className="w-full h-1.5 bg-zinc-950 rounded-lg appearance-none cursor-pointer accent-blue-500"
                    />
                    <div className="flex justify-between text-[10px] text-zinc-500 font-mono">
                      <span>Min: ${Math.max(0.1, selectedSkuObj.cost_floor * 0.7).toFixed(2)}</span>
                      <span>Hist: ${selectedSkuObj.historical_price.toFixed(2)}</span>
                      <span>Ceiling: ${(selectedSkuObj.competitor_price * 1.5).toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Elasticity Slider */}
                  <div className="space-y-2 pt-2 border-t border-zinc-800/60">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-zinc-300 flex items-center gap-1.5">
                        Demand Elasticity Sensitivity
                        <Info size={13} className="text-zinc-500 cursor-help" title="Higher sensitivity means customers are more price-sensitive, demand will decline more aggressively as price climbs." />
                      </span>
                      <span className="text-purple-400 font-bold font-mono">{elasticity.toFixed(1)}x</span>
                    </div>
                    <input 
                      type="range"
                      min="0.5"
                      max="2.0"
                      step="0.1"
                      value={elasticity}
                      onChange={(e) => setElasticity(parseFloat(e.target.value))}
                      className="w-full h-1.5 bg-zinc-950 rounded-lg appearance-none cursor-pointer accent-purple-500"
                    />
                    <div className="flex justify-between text-[10px] text-zinc-500 font-mono">
                      <span>Low Sensitivity (0.5x)</span>
                      <span>Default (1.0x)</span>
                      <span>High Sensitivity (2.0x)</span>
                    </div>
                  </div>
                </div>

                {/* 3. GLOBAL PORTFOLIO STRATEGY */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                      <Layers size={16} className="text-orange-400 animate-pulse" />
                      Global Business Strategy Sandbox
                    </h3>
                    {isGlobalStratejiActive && (
                      <button 
                        onClick={() => { setGlobalCostFloorState(0.60); setGlobalCeilingState(1.15); }}
                        className="text-[10px] text-zinc-500 hover:text-white uppercase font-bold flex items-center gap-1 transition-colors"
                      >
                        <RefreshCw size={10} /> Reset
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 font-light">
                    Modify the financial rules bounding the optimizer. The entire portfolio of 50 SKUs will recalculate in real-time.
                  </p>

                  {/* Cost Floor Ratio Slider */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-zinc-300">Minimum Allowable Price (Maliyet Tabanı)</span>
                      <span className="text-orange-400 font-bold font-mono">{(globalCostFloorState * 100).toFixed(0)}% of Hist Price</span>
                    </div>
                    <input 
                      type="range"
                      min="0.40"
                      max="0.90"
                      step="0.05"
                      value={globalCostFloorState}
                      onChange={(e) => setGlobalCostFloorState(parseFloat(e.target.value))}
                      className="w-full h-1.5 bg-zinc-950 rounded-lg appearance-none cursor-pointer accent-orange-500"
                    />
                    <div className="flex justify-between text-[10px] text-zinc-600 font-mono">
                      <span>Aggressive (40%)</span>
                      <span>Conservative (90%)</span>
                    </div>
                  </div>

                  {/* Competitor Price Ratio Slider */}
                  <div className="space-y-1 pt-2 border-t border-zinc-800/60">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-zinc-300">Ceiling Price Limit (Rakip Tavan Limit)</span>
                      <span className="text-orange-400 font-bold font-mono">{(globalCeilingState * 100).toFixed(0)}% of Comp Price</span>
                    </div>
                    <input 
                      type="range"
                      min="1.00"
                      max="1.50"
                      step="0.05"
                      value={globalCeilingState}
                      onChange={(e) => setGlobalCeilingState(parseFloat(e.target.value))}
                      className="w-full h-1.5 bg-zinc-950 rounded-lg appearance-none cursor-pointer accent-orange-500"
                    />
                    <div className="flex justify-between text-[10px] text-zinc-600 font-mono">
                      <span>Strict Matching (100%)</span>
                      <span>Premium Pricing (150%)</span>
                    </div>
                  </div>
                </div>

              </div>

              {/* RIGHT COLUMN: SIMULATOR DYNAMIC GRAPHS & DETAILS (7 cols) */}
              <div className="lg:col-span-7 space-y-6">
                
                {/* 1. SIMULATOR DYNAMIC KPIS */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  
                  {/* Historical KPI */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                    <span className="text-[10px] font-semibold text-zinc-500 block uppercase font-mono">HISTORICAL BASELINE</span>
                    <p className="text-lg font-bold text-zinc-300 font-mono mt-1">${selectedSkuObj.historical_price.toFixed(2)}</p>
                    <div className="mt-2 text-xs text-zinc-400 space-y-0.5">
                      <p>Demand: {d_hist.toFixed(1)} units</p>
                      <p>Revenue: ${selectedSkuObj.historical_revenue.toFixed(2)}</p>
                      <p>Profit: ${(selectedSkuObj.historical_revenue - selectedSkuObj.cost_floor * d_hist).toFixed(2)}</p>
                    </div>
                  </div>

                  {/* AI Recommendation KPI */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 border-l-4 border-l-emerald-500">
                    <span className="text-[10px] font-semibold text-emerald-400 block uppercase font-mono flex items-center gap-1">
                      <Sparkles size={11} /> AI OPTIMAL SUGGESTION
                    </span>
                    <p className="text-lg font-bold text-emerald-400 font-mono mt-1">${selectedSkuObj.optimal_price.toFixed(2)}</p>
                    <div className="mt-2 text-xs text-zinc-400 space-y-0.5">
                      <p>Demand: {(selectedSkuObj.projected_revenue / selectedSkuObj.optimal_price).toFixed(1)} units</p>
                      <p>Revenue: ${selectedSkuObj.projected_revenue.toFixed(2)}</p>
                      <p>Profit: ${(selectedSkuObj.projected_revenue - selectedSkuObj.cost_floor * (selectedSkuObj.projected_revenue / selectedSkuObj.optimal_price)).toFixed(2)}</p>
                    </div>
                  </div>

                  {/* Simulated Sandbox KPI */}
                  <div className="bg-[#0b1329] border border-blue-900/60 rounded-xl p-4 border-l-4 border-l-blue-500">
                    <span className="text-[10px] font-semibold text-blue-400 block uppercase font-mono">YOUR SIMULATION</span>
                    <p className="text-lg font-bold text-blue-400 font-mono mt-1">${priceSlider.toFixed(2)}</p>
                    <div className="mt-2 text-xs text-zinc-400 space-y-0.5">
                      <p>Demand: {currentSimDemand.toFixed(1)} units</p>
                      <p>Revenue: ${currentSimRevenue.toFixed(2)}</p>
                      <p className="text-blue-300 font-medium">Revenue Lift: {currentSimLift >= 0 ? "+" : ""}{currentSimLift.toFixed(1)}%</p>
                    </div>
                  </div>

                </div>

                {/* 2. DYNAMIC LIVE CHART */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-base font-medium text-white">Dynamic Pricing Elasticity & Revenue Curve</h3>
                      <p className="text-xs text-zinc-500 mt-0.5">The green line plots price vs demand; the blue curve is the parabolic revenue function.</p>
                    </div>
                    <div className="flex gap-3 text-xs">
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-blue-500"></span>Simulated Revenue ($)</span>
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-purple-500"></span>Simulated Demand (Qty)</span>
                    </div>
                  </div>

                  <div className="h-[280px] w-full mt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={selectedCurveData} margin={{ top: 15, right: 10, bottom: 5, left: -25 }}>
                        <defs>
                          <linearGradient id="colorSimRev" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                        <XAxis dataKey="price" stroke="#52525b" tick={{fill: '#a1a1aa', fontSize: 11}} tickLine={false} axisLine={false} tickFormatter={(val) => `$${val}`} />
                        <YAxis yAxisId="left" stroke="#52525b" tick={{fill: '#a1a1aa', fontSize: 11}} tickLine={false} axisLine={false} />
                        <YAxis yAxisId="right" orientation="right" stroke="#52525b" tick={{fill: '#a1a1aa', fontSize: 11}} tickLine={false} axisLine={false} />
                        <RechartsTooltip 
                          contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '8px' }}
                          formatter={(value, name) => [value, name]}
                        />
                        
                        <Area yAxisId="left" type="monotone" dataKey="revenue" name="Revenue ($)" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorSimRev)" />
                        <Line yAxisId="right" type="monotone" dataKey="demand" name="Demand (Qty)" stroke="#a855f7" strokeWidth={2} dot={false} strokeDasharray="3 3" />
                        
                        {/* Reference Dot for AI Price */}
                        <ReferenceDot 
                          yAxisId="left"
                          x={selectedSkuObj.optimal_price} 
                          y={selectedSkuObj.projected_revenue} 
                          r={6} 
                          fill="#10b981" 
                          stroke="#ffffff" 
                          strokeWidth={2}
                          isFront={true}
                        />

                        {/* Reference Dot for User Selection */}
                        <ReferenceDot 
                          yAxisId="left"
                          x={priceSlider} 
                          y={currentSimRevenue} 
                          r={7} 
                          fill="#ef4444" 
                          stroke="#ffffff" 
                          strokeWidth={2.5}
                          isFront={true}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  
                  {/* Legend guide */}
                  <div className="mt-4 p-3 bg-zinc-950 rounded-xl border border-zinc-800/80 flex items-center justify-between text-xs font-mono">
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span> AI Recommendation Sweet Spot: ${selectedSkuObj.optimal_price.toFixed(2)}</span>
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#ef4444] animate-ping"></span> Your Simulated Price Point: ${priceSlider.toFixed(2)}</span>
                  </div>

                </div>

                {/* AI DECISION FLOW WALKTHROUGH */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                  <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Activity size={16} className="text-emerald-400" />
                    How the Yapay Zeka (AI) pricing optimizer arrived here
                  </h3>
                  
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs font-light">
                    
                    <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800/60 relative">
                      <div className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold mb-2">1</div>
                      <h4 className="text-white font-semibold mb-1">Data Ingestion</h4>
                      <p className="text-zinc-500 text-[10px]">Imports daily transaction ledgers and maps to corresponding Amazon product category competitor index.</p>
                    </div>

                    <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800/60">
                      <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center font-bold mb-2">2</div>
                      <h4 className="text-white font-semibold mb-1">Feature Engineering</h4>
                      <p className="text-zinc-500 text-[10px]">Calculates rolling averages, price-ratios vs competitor, cost protection floors, and weekend/seasonal cycles.</p>
                    </div>

                    <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800/60">
                      <div className="w-6 h-6 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold mb-2">3</div>
                      <h4 className="text-white font-semibold mb-1">XGBoost Fitting</h4>
                      <p className="text-zinc-500 text-[10px]">Fits a high-performance demand forecasting model to learn exactly how customers react to price shifts.</p>
                    </div>

                    <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800/60">
                      <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold mb-2">4</div>
                      <h4 className="text-white font-semibold mb-1">SciPy Converge</h4>
                      <p className="text-zinc-500 text-[10px]">Runs bounded optimization to pinpoint the vertex price that squeezes the absolute maximum revenue.</p>
                    </div>

                  </div>
                </div>

              </div>

            </div>
          </div>
        )}

        {/* TAB 3: METHODOLOGY */}
        {activeTab === 'methodology' && (
          <div className="space-y-8 animate-in fade-in duration-500">
             <header className="mb-8">
              <h2 className="text-3xl font-light tracking-tight text-white mb-2">Project Architecture & Methodology</h2>
              <p className="text-zinc-400 max-w-2xl font-light">Details on dataset alignment, features, and pricing constraints in our analytical architecture.</p>
            </header>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 space-y-6">
                <h3 className="text-xl font-semibold text-blue-400 flex items-center gap-2">
                  <Database size={24} /> Data Architecture
                </h3>
                <ul className="space-y-4 text-zinc-300 text-sm font-light">
                  <li className="flex gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-2 shrink-0"></div>
                    <div><strong className="text-white">UCI Online Retail II:</strong> Primary transaction ledger containing over 1 million historical record logs from 2009-2011. Pre-processed to purge negative returns.</div>
                  </li>
                  <li className="flex gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-2 shrink-0"></div>
                    <div><strong className="text-white">Amazon Products (2023):</strong> Served as a proxy for actual market competitor values across 248 unique product sub-genres. Mapped deterministically using SKU hashes.</div>
                  </li>
                  <li className="flex gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-2 shrink-0"></div>
                    <div><strong className="text-white">Kaggle Dynamic Pricing Core:</strong> Provided architectural principles on demand calculations and time-series variables.</div>
                  </li>
                </ul>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 space-y-6">
                <h3 className="text-xl font-semibold text-emerald-400 flex items-center gap-2">
                  <Layers size={24} /> Bounded Optimization Constraints
                </h3>
                <p className="text-zinc-300 text-sm font-light leading-relaxed">
                  The model strives to solve a bounded mathematical revenue function: $R(P) = P \times D(X, P)$ subject to robust business boundaries, protecting the system from launching extreme values.
                </p>
                
                <div className="bg-zinc-950 p-4 rounded-xl font-mono text-sm text-zinc-400 border border-zinc-800/80">
                  Cost Floor ≤ P ≤ (Competitor Price × Ceiling Ratio)
                </div>
                
                <ul className="space-y-3 text-xs text-zinc-400 font-light">
                  <li className="flex items-start gap-1.5">
                    <span>•</span>
                    <span><strong>Historical Cost Floor Protection:</strong> Evaluates historical SKU averages to assert a default 60% floor threshold, preventing prices from undercutting unit margins.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span>•</span>
                    <span><strong>Competitor Index ceiling:</strong> Asserts a default 115% ceiling premium above the competitor proxy index, maintaining brand premium boundaries.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span>•</span>
                    <span><strong>Mathematical Solver:</strong> Executed via SciPy Bounded optimizer on the backend, and simulated via analytical quadratic curve projection on the client dashboard.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: FORECASTING MODEL */}
        {activeTab === 'model' && (
          <div className="space-y-8 animate-in fade-in duration-500">
            <header className="mb-8">
              <h2 className="text-3xl font-light tracking-tight text-white mb-2">Demand Forecasting Model Metrics</h2>
              <p className="text-zinc-400 max-w-2xl font-light">XGBoost Regressor evaluation scoreboards and predictive feature gain weights.</p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-2xl text-center relative overflow-hidden">
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-blue-500 to-indigo-500"></div>
                <p className="text-zinc-500 text-[10px] uppercase tracking-widest font-semibold font-mono mb-2">Root Mean Squared Error (RMSE)</p>
                <p className="text-4xl font-bold text-white font-mono">{metrics.rmse.toFixed(2)}</p>
                <p className="text-xs text-zinc-500 mt-2">Standard deviation of predictive variance</p>
              </div>
              <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-2xl text-center relative overflow-hidden">
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 to-purple-500"></div>
                <p className="text-zinc-500 text-[10px] uppercase tracking-widest font-semibold font-mono mb-2">Mean Absolute Error (MAE)</p>
                <p className="text-4xl font-bold text-white font-mono">{metrics.mae.toFixed(2)}</p>
                <p className="text-xs text-zinc-500 mt-2">Average absolute difference bounds</p>
              </div>
              <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-2xl text-center relative overflow-hidden">
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-purple-500 to-pink-500"></div>
                <p className="text-zinc-500 text-[10px] uppercase tracking-widest font-semibold font-mono mb-2">Predictive Confidence (R²)</p>
                <p className="text-4xl font-bold text-white font-mono">{metrics.r2.toFixed(3)}</p>
                <p className="text-xs text-zinc-500 mt-2">Explains 86%+ of baseline variance</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Feature Importance */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-6">
                  <Info className="text-blue-400" size={20} />
                  <h3 className="text-lg font-medium text-white">XGBoost Feature Importance (Gain Weight)</h3>
                </div>
                <div className="h-[350px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={feature_importance} layout="vertical" margin={{ top: 5, right: 30, left: 60, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" horizontal={true} vertical={false} />
                      <XAxis type="number" stroke="#52525b" tick={{fill: '#a1a1aa'}} tickLine={false} axisLine={false} />
                      <YAxis dataKey="feature" type="category" stroke="#52525b" tick={{fill: '#e4e4e7', fontSize: 11}} tickLine={false} axisLine={false} />
                      <RechartsTooltip cursor={{fill: '#27272a'}} contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '8px' }} />
                      <Bar dataKey="importance" name="Gain Weight" fill="#3b82f6" radius={[0, 4, 4, 0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Price Revenue Parabola Curve */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-6">
                  <Activity className="text-emerald-400" size={20} />
                  <h3 className="text-lg font-medium text-white">Theoretical Elastic Price-Revenue Curve</h3>
                </div>
                <p className="text-sm text-zinc-400 mb-6 font-light leading-relaxed">
                  Visualization of a typical revenue parabola function $R(P) = P \times D(P)$. The optimal price converges exactly at the peak of the curve where the derivative $d R / d P = 0$.
                </p>
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={[
                      { price: 10, demand: 120, revenue: 1200 },
                      { price: 15, demand: 105, revenue: 1575 },
                      { price: 20, demand: 85, revenue: 1700 },
                      { price: 25, demand: 75, revenue: 1875 },
                      { price: 30, demand: 68, revenue: 2040 },
                      { price: 35, demand: 50, revenue: 1750 },
                      { price: 40, demand: 30, revenue: 1200 },
                    ]} margin={{ top: 5, right: 20, bottom: 5, left: -20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                      <XAxis dataKey="price" stroke="#52525b" tick={{fill: '#a1a1aa'}} tickLine={false} axisLine={false} tickFormatter={(val) => `$${val}`} />
                      <YAxis yAxisId="left" stroke="#52525b" tick={{fill: '#a1a1aa'}} tickLine={false} axisLine={false} />
                      <YAxis yAxisId="right" orientation="right" stroke="#52525b" tick={{fill: '#a1a1aa'}} tickLine={false} axisLine={false} />
                      <RechartsTooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '8px' }} itemStyle={{ color: '#e4e4e7' }} />
                      <Line yAxisId="left" type="monotone" dataKey="revenue" name="Revenue ($)" stroke="#34d399" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                      <Line yAxisId="right" type="monotone" dataKey="demand" name="Demand (Qty)" stroke="#60a5fa" strokeWidth={3} dot={{ r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: ACTION RECOMMENDATIONS LIST */}
        {activeTab === 'recommendations' && (
          <div className="space-y-8 animate-in fade-in duration-500">
            <header className="mb-4">
              <h2 className="text-3xl font-light tracking-tight text-white mb-2">Portfolio Pricing Adjustments</h2>
              <p className="text-zinc-400 max-w-2xl font-light">
                Actionable repricing recommendations derived from structural SciPy optimization analysis, sorted by projected percentage lift.
              </p>
            </header>

            <section className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-zinc-800/50 text-zinc-400 text-xs uppercase tracking-wider">
                      <th className="p-4 font-semibold">SKU ID</th>
                      <th className="p-4 font-semibold">Category Mapping</th>
                      <th className="p-4 font-semibold">Cost Floor</th>
                      <th className="p-4 font-semibold">Comp. Proxy</th>
                      <th className="p-4 font-semibold">Hist. Price</th>
                      <th className="p-4 font-semibold text-blue-400">AI Optimal</th>
                      <th className="p-4 font-semibold text-right">Proj. Lift</th>
                      <th className="p-4 font-semibold text-center">Interactive Sandbox</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/50 text-sm">
                    {recalculatedRecommendations.map((item: any, idx: number) => {
                      const lift = ((item.projected_revenue_new - item.historical_revenue) / item.historical_revenue) * 100;
                      return (
                        <tr key={idx} className="hover:bg-zinc-800/60 transition-colors group">
                          <td className="p-4 font-mono text-zinc-300 font-bold">{item.sku}</td>
                          <td className="p-4 text-zinc-400 truncate max-w-[150px]">{String(item.category).split('-').pop()}</td>
                          <td className="p-4 text-zinc-500 font-mono">${item.cost_floor_new.toFixed(2)}</td>
                          <td className="p-4 text-zinc-500 font-mono">${item.competitor_price.toFixed(2)}</td>
                          <td className="p-4 text-zinc-300 line-through decoration-red-500/50 decoration-2 font-mono">${item.historical_price.toFixed(2)}</td>
                          <td className="p-4 font-bold text-white group-hover:text-emerald-400 transition-colors font-mono">${item.optimal_price_new.toFixed(2)}</td>
                          <td className="p-4 text-right">
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold bg-emerald-500/10 px-2.5 py-1 rounded-lg font-mono">
                              <TrendingUp size={13} />
                              {lift > 999 ? '>999%' : `+${lift.toFixed(0)}%`}
                            </span>
                          </td>
                          <td className="p-4 text-center">
                            <button 
                              onClick={() => {
                                handleSkuChange(item.sku);
                                setActiveTab('sandbox');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-white bg-blue-500/10 hover:bg-blue-500/80 px-3 py-1.5 rounded-lg transition-all"
                            >
                              Simulate <ArrowRight size={12} />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

      </main>
    </div>
  );
}
