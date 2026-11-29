import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { FinanceOverviewDto } from '../../core/api/services';
import type { TenantScope } from '../../types/erp';

export type DatePeriod = 'Weekly' | 'Monthly' | 'Yearly';
type MetricKey = 'revenue' | 'expenses' | 'profit';

interface FinancePoint {
  label: string;
  fullLabel: string;
  revenue: number;
  expenses: number;
  profit: number;
}

interface FinanceOverviewCardProps {
  tenantScope: TenantScope;
  overview: FinanceOverviewDto | null;
  period: DatePeriod;
  onPeriodChange: (period: DatePeriod) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onViewFinance?: () => void;
}

function formatCurrency(val: number): string {
  const abs = Math.abs(val);
  const formatted =
    abs >= 1000
      ? abs.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
      : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${val < 0 ? '-' : ''}$${formatted}`;
}

function formatAxisCurrency(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1000) {
    return `${val < 0 ? '-' : ''}$${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  }
  return `${val < 0 ? '-' : ''}$${Math.round(abs)}`;
}

function buildSmoothPath(coords: { x: number; y: number }[]): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  if (coords.length === 2) {
    return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)} L ${coords[1].x.toFixed(
      2
    )} ${coords[1].y.toFixed(2)}`;
  }

  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  const tension = 0.22;

  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(
      2
    )}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
}

interface MetricCardConfig {
  metricKey: MetricKey;
  title: string;
  subtitle: string;
  positiveIsGood: boolean;
  strokeClass: string;
  dotStrokeClass: string;
  glowFillClass: string;
  textAccentClass: string;
  iconBoxClass: string;
  areaTopOpacity: number;
  showAvgBaseline?: boolean;
  icon: React.ReactNode;
}

const CARD_CONFIGS: MetricCardConfig[] = [
  {
    metricKey: 'revenue',
    title: 'Total Revenue',
    subtitle: 'Gross sales inflow',
    positiveIsGood: true,
    strokeClass: 'stroke-[#1E396A] dark:stroke-[#93C5FD]',
    dotStrokeClass: 'stroke-[#1E396A] dark:stroke-[#93C5FD]',
    glowFillClass: 'fill-[#1E396A]/15 dark:fill-[#93C5FD]/25',
    textAccentClass: 'text-[#1E396A] dark:text-[#93C5FD]',
    iconBoxClass:
      'bg-[#1E396A]/8 dark:bg-[#396BA4]/20 text-[#1E396A] dark:text-[#93C5FD] border-[#1E396A]/15 dark:border-[#396BA4]/30',
    areaTopOpacity: 0.18,
    icon: <Wallet className="h-4 w-4" />,
  },
  {
    metricKey: 'expenses',
    title: 'Total Expenses',
    subtitle: 'Operating & stock outflow',
    positiveIsGood: false,
    strokeClass: 'stroke-[#F05D21] dark:stroke-[#FF7A45]',
    dotStrokeClass: 'stroke-[#F05D21] dark:stroke-[#FF7A45]',
    glowFillClass: 'fill-[#F05D21]/15 dark:fill-[#FF7A45]/25',
    textAccentClass: 'text-[#F05D21] dark:text-[#FF7A45]',
    iconBoxClass:
      'bg-[#F05D21]/10 dark:bg-[#F05D21]/15 text-[#F05D21] dark:text-[#FF7A45] border-[#F05D21]/20 dark:border-[#F05D21]/30',
    areaTopOpacity: 0.13,
    showAvgBaseline: true,
    icon: <Receipt className="h-4 w-4" />,
  },
  {
    metricKey: 'profit',
    title: 'Net Profit',
    subtitle: 'Bottom-line surplus',
    positiveIsGood: true,
    strokeClass: 'stroke-[#396BA4] dark:stroke-[#38BDF8]',
    dotStrokeClass: 'stroke-[#396BA4] dark:stroke-[#38BDF8]',
    glowFillClass: 'fill-[#396BA4]/15 dark:fill-[#38BDF8]/25',
    textAccentClass: 'text-[#396BA4] dark:text-[#38BDF8]',
    iconBoxClass:
      'bg-[#396BA4]/10 dark:bg-[#396BA4]/20 text-[#396BA4] dark:text-[#38BDF8] border-[#396BA4]/20 dark:border-[#396BA4]/30',
    areaTopOpacity: 0.2,
    icon: <TrendingUp className="h-4 w-4" />,
  },
];

interface SingleFinanceChartCardProps {
  config: MetricCardConfig;
  period: DatePeriod;
  tenantScope: TenantScope;
  overview: FinanceOverviewDto | null;
  loading?: boolean;
}

const SingleFinanceChartCard: React.FC<SingleFinanceChartCardProps> = ({
  config,
  period,
  tenantScope,
  overview,
  loading,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    setHoveredIdx(null);
  }, [period]);

  const series: FinancePoint[] = useMemo(() => {
    if (!overview?.series || overview.series.length === 0) return [];
    return overview.series.map((pt) => ({
      label: pt.label,
      fullLabel: pt.label,
      revenue: pt.revenue,
      expenses: pt.expenses,
      profit: pt.netProfit,
    }));
  }, [overview]);

  const periodLabel =
    period === 'Weekly'
      ? '7-day performance'
      : period === 'Monthly'
      ? 'Monthly trend'
      : 'Annual trajectory';
  const avgDivisorLabel = period === 'Weekly' ? 'day' : period === 'Monthly' ? 'mo' : 'yr';

  const metrics = useMemo(() => {
    const totalRevenue = overview?.totalRevenue ?? 0;
    const totalExpenses = overview?.totalExpenses ?? 0;
    const totalProfit = overview?.netProfit ?? totalRevenue - totalExpenses;

    const value =
      config.metricKey === 'revenue'
        ? totalRevenue
        : config.metricKey === 'expenses'
        ? totalExpenses
        : totalProfit;

    const pct =
      config.metricKey === 'revenue'
        ? overview?.revenueChangePercent ?? 0
        : config.metricKey === 'expenses'
        ? overview?.expenseChangePercent ?? 0
        : overview?.profitChangePercent ?? 0;

    const avg = series.length > 0 ? value / series.length : 0;
    const profitMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    return { value, pct, avg, profitMargin };
  }, [overview, series, config.metricKey]);

  const pointValues = useMemo(
    () => series.map((p) => p[config.metricKey]),
    [series, config.metricKey]
  );

  const hasNonZeroActivity =
    series.length > 0 && (pointValues.some((v) => v !== 0) || metrics.value !== 0);

  const width = 380;
  const height = 186;
  const padLeft = 46;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;

  const minVal = Math.min(0, ...pointValues);
  const rawMax = Math.max(100, ...pointValues);
  const maxVal = rawMax * 1.14;
  const valueSpan = Math.max(1, maxVal - minVal);

  const getX = (idx: number) =>
    padLeft + (series.length > 1 ? (idx / (series.length - 1)) * (width - padLeft - padRight) : (width - padLeft - padRight) / 2);

  const getY = (val: number) =>
    height - padBottom - ((val - minVal) / valueSpan) * (height - padTop - padBottom);

  const coords = pointValues.map((val, idx) => ({ x: getX(idx), y: getY(val) }));
  const linePath = buildSmoothPath(coords);
  const baselineY = getY(0).toFixed(2);
  const areaPath =
    series.length > 0
      ? `${linePath} L ${getX(series.length - 1).toFixed(2)} ${baselineY} L ${getX(0).toFixed(
          2
        )} ${baselineY} Z`
      : '';

  const gridTicks = [0, 0.33, 0.66, 1].map((fraction) => {
    const val = minVal + fraction * valueSpan;
    return { val, y: getY(val) };
  });

  const avgY = getY(metrics.avg);
  const gradId = `finCardGrad-${tenantScope}-${config.metricKey}`;
  const isUp = metrics.pct >= 0;
  const isPositiveOutcome = config.positiveIsGood ? isUp : !isUp;
  const trendColor = isPositiveOutcome
    ? 'text-[#16A34A] dark:text-emerald-400'
    : 'text-[#F05D21] dark:text-[#FF7A45]';

  const safeHoveredIdx = hoveredIdx !== null && hoveredIdx < series.length ? hoveredIdx : null;
  const activePoint = safeHoveredIdx !== null ? series[safeHoveredIdx] : null;
  const activePointVal = activePoint ? activePoint[config.metricKey] : 0;
  const activePointMargin =
    activePoint && activePoint.revenue > 0
      ? (activePoint.profit / activePoint.revenue) * 100
      : 0;

  return (
    <article className="h-full flex flex-col justify-between bg-white dark:bg-[#111B2E] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_22px_-12px_rgba(30,57,106,0.12)] dark:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.48)] p-4 sm:p-5 transition-shadow duration-200 hover:shadow-[0_2px_6px_rgba(15,23,42,0.05),0_12px_28px_-12px_rgba(30,57,106,0.16)]">
      {/* Top Header + Prominent Figure */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#1E396A] dark:text-white tracking-tight truncate">
              {config.title}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {config.subtitle} · {periodLabel}
            </p>
          </div>
          <div
            className={`h-8 w-8 rounded-xl border flex items-center justify-center shrink-0 ${config.iconBoxClass}`}
            aria-hidden="true"
          >
            {config.icon}
          </div>
        </div>

        <div>
          <p className="text-2xl font-bold tracking-tight text-[#1E396A] dark:text-white tabular-nums leading-none">
            {loading ? '...' : formatCurrency(metrics.value)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${trendColor}`}>
              {isUp ? (
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />
              )}
              {isUp ? '+' : ''}
              {metrics.pct.toFixed(1)}%
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {config.metricKey === 'profit'
                ? `${metrics.profitMargin.toFixed(1)}% net margin`
                : 'period delta'}
            </span>
          </div>
        </div>
      </div>

      {/* Independent Smooth SVG Chart or Empty / Loading State */}
      <div className="relative mt-4 pt-1">
        {loading ? (
          <div className="h-44 sm:h-48 rounded-xl bg-[#F4F6F9] dark:bg-[#0D1628] animate-pulse flex items-center justify-center text-xs text-slate-400">
            Loading chart...
          </div>
        ) : !hasNonZeroActivity ? (
          <div className="h-44 sm:h-48 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-[#F4F6F9]/50 dark:bg-[#0D1628]/50 flex flex-col items-center justify-center px-4 text-center">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              No {config.title.toLowerCase()} recorded
            </p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
              Real database transactions for this {period.toLowerCase()} window will appear here.
            </p>
          </div>
        ) : (
          <svg
            key={`${period}-${config.metricKey}`}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-44 sm:h-48 overflow-visible select-none"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="currentColor"
                  stopOpacity={config.areaTopOpacity}
                  className={config.textAccentClass}
                />
                <stop
                  offset="100%"
                  stopColor="currentColor"
                  stopOpacity="0"
                  className={config.textAccentClass}
                />
              </linearGradient>
            </defs>

            {gridTicks.map((tick, i) => (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={width - padRight}
                  y2={tick.y}
                  className="stroke-slate-200/80 dark:stroke-slate-800"
                  strokeDasharray={i === 0 ? undefined : '3 4'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-medium tabular-nums"
                >
                  {formatAxisCurrency(tick.val)}
                </text>
              </g>
            ))}

            {config.showAvgBaseline && (
              <line
                x1={padLeft}
                y1={avgY}
                x2={width - padRight}
                y2={avgY}
                className="stroke-[#F05D21]/40 dark:stroke-[#FF7A45]/45"
                strokeDasharray="5 4"
                strokeWidth="1.2"
              />
            )}

            <path d={areaPath} fill={`url(#${gradId})`} />

            {safeHoveredIdx !== null && (
              <line
                x1={getX(safeHoveredIdx)}
                y1={padTop}
                x2={getX(safeHoveredIdx)}
                y2={height - padBottom}
                className="stroke-slate-300 dark:stroke-slate-600"
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
            )}

            <path
              d={linePath}
              fill="none"
              className={`${config.strokeClass} transition-all duration-300`}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {series.map((pt, idx) => {
              const cx = getX(idx);
              const cy = getY(pt[config.metricKey]);
              const isActive = safeHoveredIdx === idx;
              const colWidth =
                series.length > 1 ? (width - padLeft - padRight) / (series.length - 1) : 60;

              return (
                <g key={`${pt.label}-${idx}`}>
                  {isActive && <circle cx={cx} cy={cy} r="8" className={config.glowFillClass} />}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isActive ? 4.5 : 2.8}
                    className={`fill-white dark:fill-[#111B2E] ${config.dotStrokeClass} transition-all duration-150`}
                    strokeWidth="2.1"
                  />
                  <text
                    x={cx}
                    y={height - 6}
                    textAnchor="middle"
                    className={`text-[10.5px] tabular-nums transition-colors ${
                      isActive
                        ? 'fill-[#1E396A] dark:fill-white font-bold'
                        : 'fill-slate-500 dark:fill-slate-400 font-medium'
                    }`}
                  >
                    {pt.label}
                  </text>
                  <rect
                    x={cx - colWidth / 2}
                    y={0}
                    width={colWidth}
                    height={height}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                  />
                </g>
              );
            })}
          </svg>
        )}

        {activePoint && safeHoveredIdx !== null && hasNonZeroActivity && (
          <div
            className={`pointer-events-none absolute top-1 z-20 rounded-xl bg-white/95 dark:bg-[#0D1628]/95 backdrop-blur-md px-3 py-2 text-xs shadow-lg border border-slate-200 dark:border-slate-700 min-w-[144px] ${
              safeHoveredIdx >= Math.ceil(series.length / 2) ? 'right-1' : 'left-10'
            }`}
          >
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {activePoint.fullLabel}
            </p>
            <p className={`mt-0.5 text-sm font-bold tabular-nums ${config.textAccentClass}`}>
              {formatCurrency(activePointVal)}
            </p>
            {config.metricKey === 'profit' && (
              <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                {activePointMargin.toFixed(1)}% point margin
              </p>
            )}
          </div>
        )}
      </div>

      {/* Subtle Financial Footer */}
      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/90 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          Avg per {avgDivisorLabel}:{' '}
          <strong className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
            {formatCurrency(metrics.avg)}
          </strong>
        </span>
        <span className="tabular-nums text-slate-400 dark:text-slate-500">
          Latest: {formatCurrency(pointValues[pointValues.length - 1] ?? 0)}
        </span>
      </div>
    </article>
  );
};

export const FinanceOverviewCard: React.FC<FinanceOverviewCardProps> = ({
  tenantScope,
  overview,
  period,
  onPeriodChange,
  loading = false,
  error = null,
  onRetry,
  onViewFinance,
}) => {
  return (
    <section aria-label="Finance Overview" className="w-full space-y-3.5">
      {/* Header Row: Title on Left, Single Shared Segmented Filter on Top-Right */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="text-sm sm:text-base font-bold text-[#1E396A] dark:text-white tracking-tight">
            Finance Overview
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {tenantScope === 'pharmacy'
              ? 'Pharmacy revenue, expenses & net profit'
              : 'Pharmaceutical revenue, expenses & net profit'}
          </span>
          {onViewFinance && (
            <button
              type="button"
              onClick={onViewFinance}
              className="text-xs font-semibold text-[#396BA4] dark:text-sky-400 hover:text-[#1E396A] dark:hover:text-sky-300 whitespace-nowrap shrink-0 transition-colors"
            >
              Open Ledger →
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Finance overview shared date filter"
          className="inline-flex self-start sm:self-auto items-center rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#111B2E] p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(30,57,106,0.14)] dark:shadow-[0_6px_16px_-10px_rgba(0,0,0,0.5)] shrink-0"
        >
          {(['Weekly', 'Monthly', 'Yearly'] as const).map((tab) => {
            const active = period === tab;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={active}
                onClick={() => onPeriodChange(tab)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
                  active
                    ? 'bg-[#1E396A] dark:bg-[#396BA4] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#1E396A] dark:hover:text-white hover:bg-[#F4F6F9] dark:hover:bg-[#0D1628]/70'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#DC2626] dark:text-red-300">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#DC2626] text-white font-semibold"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Three Independent Chart Cards in One Horizontal Row (Desktop/Laptop/Tablet) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 xl:gap-5 items-stretch">
        {CARD_CONFIGS.map((config) => (
          <SingleFinanceChartCard
            key={`${tenantScope}-${config.metricKey}`}
            config={config}
            period={period}
            tenantScope={tenantScope}
            overview={overview}
            loading={loading}
          />
        ))}
      </div>
    </section>
  );
};
