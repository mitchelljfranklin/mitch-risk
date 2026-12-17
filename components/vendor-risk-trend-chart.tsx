import { ragIndicatorClass, type ScoreThresholds } from "@/lib/utils";

export type VendorRiskTrendChartPoint = {
  id: string;
  score: number;
  scoreLabel: string;
  dateLabel: string;
};

export function VendorRiskTrendChart({
  points,
  ariaLabel,
  thresholds,
}: {
  points: VendorRiskTrendChartPoint[];
  ariaLabel: string;
  thresholds?: ScoreThresholds;
}) {
  if (points.length === 0) return null;
  const latestScore = points[points.length - 1]?.score ?? null;
  const scores = points.map((point) => point.score);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  const lowerBound =
    maxScore === minScore
      ? Math.max(0, minScore - 0.1)
      : Math.max(0, minScore - 0.05);
  const upperBound =
    maxScore === minScore
      ? Math.min(1, maxScore + 0.1)
      : Math.min(1, maxScore + 0.05);
  const range = Math.max(0.01, upperBound - lowerBound);
  const width = 520;
  const topPadding = 10;
  const chartHeight = 44;
  const xStep = points.length > 1 ? (width - 24) / (points.length - 1) : 0;

  const coordinates = points.map((point, index) => {
    const x = points.length > 1 ? 12 + index * xStep : width / 2;
    const y =
      topPadding + (1 - (point.score - lowerBound) / range) * chartHeight;
    return { ...point, x, y };
  });
  const linePoints = coordinates
    .map((point) => `${point.x},${point.y}`)
    .join(" ");
  const areaPoints =
    coordinates.length > 0
      ? `${coordinates[0]!.x},${topPadding + chartHeight} ${linePoints} ${coordinates[coordinates.length - 1]!.x},${topPadding + chartHeight}`
      : "";

  return (
    <div
      className={ragIndicatorClass(latestScore, thresholds)}
      role="group"
      aria-label={ariaLabel}
    >
      <div dir="ltr">
        <svg
          viewBox={`0 0 ${width} 64`}
          className="aspect-[520/64] w-full overflow-visible"
          aria-hidden="true"
        >
          <line
            x1="12"
            y1={topPadding + chartHeight}
            x2={width - 12}
            y2={topPadding + chartHeight}
            stroke="var(--border)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          {coordinates.length > 1 ? (
            <>
              <polygon points={areaPoints} fill="currentColor" opacity="0.12" />
              <polyline
                points={linePoints}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : null}
          {coordinates.map((point, index) => (
            <circle
              key={point.id}
              cx={point.x}
              cy={point.y}
              r={index === coordinates.length - 1 ? 4 : 3}
              fill="currentColor"
              stroke="var(--card)"
              strokeWidth="2"
            />
          ))}
        </svg>
        <div className="relative mt-1 h-9 text-xs">
          {coordinates.map((point, index) => {
            const isFirst = index === 0 && coordinates.length > 1;
            const isLast =
              index === coordinates.length - 1 && coordinates.length > 1;
            const translateX = isFirst ? "none" : isLast ? "-100%" : "-50%";
            return (
              <div
                key={point.id}
                className="absolute top-0 flex flex-col gap-0.5 whitespace-nowrap"
                style={{
                  left: `${(point.x / width) * 100}%`,
                  transform: `translateX(${translateX})`,
                  alignItems: isFirst
                    ? "flex-start"
                    : isLast
                      ? "flex-end"
                      : "center",
                }}
              >
                <span
                  className={
                    index === coordinates.length - 1
                      ? "text-foreground font-semibold tabular-nums"
                      : "text-muted-foreground tabular-nums"
                  }
                >
                  {point.scoreLabel}
                </span>
                <span className="text-muted-foreground">{point.dateLabel}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
