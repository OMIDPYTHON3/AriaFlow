import type { SpeedSample } from '../../types/aria2'
import { formatSpeed } from '../../lib/format'
import { cn } from '../../lib/cn'

interface SpeedChartProps {
  samples: SpeedSample[]
  className?: string
  compact?: boolean
}

export function SpeedChart({ samples, className, compact = false }: SpeedChartProps) {
  const data = samples.slice(compact ? -45 : -90)
  const width = 800
  const height = compact ? 100 : 180
  const topPadding = 12
  const bottomPadding = 10
  const usableHeight = height - topPadding - bottomPadding
  const maxValue = Math.max(1, ...data.flatMap((sample) => [sample.download, sample.upload])) * 1.12

  const xFor = (index: number) =>
    data.length <= 1 ? width : (index / (data.length - 1)) * width
  const yFor = (value: number) => topPadding + usableHeight - (value / maxValue) * usableHeight

  const makeLine = (key: 'download' | 'upload') =>
    data.map((sample, index) => `${index === 0 ? 'M' : 'L'}${xFor(index).toFixed(1)},${yFor(sample[key]).toFixed(1)}`).join(' ')

  const downloadLine = makeLine('download')
  const uploadLine = makeLine('upload')
  const downloadArea =
    data.length > 1
      ? `${downloadLine} L${width},${height - bottomPadding} L0,${height - bottomPadding} Z`
      : ''
  const latest = data[data.length - 1]

  return (
    <div className={cn('speed-chart', compact && 'speed-chart--compact', className)}>
      <div className="speed-chart__legend" aria-hidden="true">
        <span className="speed-chart__legend-item speed-chart__legend-item--download">
          <span className="speed-chart__swatch" /> Download
          <strong>{formatSpeed(latest?.download ?? 0)}</strong>
        </span>
        <span className="speed-chart__legend-item speed-chart__legend-item--upload">
          <span className="speed-chart__swatch" /> Upload
          <strong>{formatSpeed(latest?.upload ?? 0)}</strong>
        </span>
      </div>
      {data.length > 1 ? (
        <svg
          className="speed-chart__svg"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Bandwidth graph. Current download speed ${formatSpeed(latest?.download ?? 0)}, upload speed ${formatSpeed(latest?.upload ?? 0)}.`}
        >
          {[0.25, 0.5, 0.75].map((fraction) => (
            <line
              key={fraction}
              className="speed-chart__grid"
              x1={0}
              x2={width}
              y1={topPadding + usableHeight * fraction}
              y2={topPadding + usableHeight * fraction}
            />
          ))}
          <path className="speed-chart__area" d={downloadArea} />
          <path className="speed-chart__line speed-chart__line--upload" d={uploadLine} />
          <path className="speed-chart__line speed-chart__line--download" d={downloadLine} />
          <circle
            className="speed-chart__dot speed-chart__dot--download"
            cx={xFor(data.length - 1)}
            cy={yFor(latest?.download ?? 0)}
            r={4}
          />
          <circle
            className="speed-chart__dot speed-chart__dot--upload"
            cx={xFor(data.length - 1)}
            cy={yFor(latest?.upload ?? 0)}
            r={3}
          />
        </svg>
      ) : (
        <div className="speed-chart__empty">
          <span className="speed-chart__pulse" />
          Waiting for live bandwidth samples…
        </div>
      )}
      <div className="speed-chart__axis" aria-hidden="true">
        <span>Peak {data.length > 1 ? formatSpeed(maxValue / 1.12) : '--'}</span>
        <span>{data.length > 1 ? 'Live' : 'No data'}</span>
      </div>
    </div>
  )
}
