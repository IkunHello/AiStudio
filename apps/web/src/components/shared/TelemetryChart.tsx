import * as echarts from 'echarts';
import React, { useEffect, useRef } from 'react';
import type { TelemetryPoint } from '../../types/protocol';

interface TelemetryChartProps {
  mode: 'temperature' | 'memory';
  history: TelemetryPoint[];
  theme: 'dark' | 'light';
  gpuTripC?: number;
  vramSafeLimitGb?: number;
}

export const TelemetryChart: React.FC<TelemetryChartProps> = ({
  mode,
  history,
  theme,
  gpuTripC = 83,
  vramSafeLimitGb = 11.0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const instance = echarts.init(containerRef.current, undefined, { renderer: 'canvas' });
    chartRef.current = instance;

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const isDark = theme === 'dark';
    const textColor = isDark ? '#9aa0aa' : '#585c65';
    const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
    const tooltipBg = isDark ? '#181a1f' : '#ffffff';
    const tooltipBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)';

    const times = history.map((p) => p.time);

    if (mode === 'temperature') {
      const hasRamTemp = history.some((p) => p.ramTemp !== null);
      chart.setOption(
        {
          animation: false,
          grid: { top: 24, left: 38, right: 16, bottom: 26 },
          tooltip: {
            trigger: 'axis',
            backgroundColor: tooltipBg,
            borderColor: tooltipBorder,
            borderWidth: 1,
            textStyle: { color: isDark ? '#f1f3f5' : '#111215', fontSize: 12 },
          },
          xAxis: {
            type: 'category',
            data: times,
            boundaryGap: false,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: textColor, fontSize: 10, interval: Math.max(1, Math.floor(times.length / 5)) },
          },
          yAxis: {
            type: 'value',
            min: 25,
            max: 95,
            splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
            axisLabel: { color: textColor, fontSize: 10, formatter: '{value}°' },
          },
          series: [
            {
              name: 'GPU 温度',
              type: 'line',
              smooth: 0.35,
              showSymbol: false,
              data: history.map((p) => p.gpuTemp),
              lineStyle: { width: 2, color: '#60a5fa' },
              itemStyle: { color: '#60a5fa' },
              areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: 'rgba(96,165,250,0.22)' },
                  { offset: 1, color: 'rgba(96,165,250,0.00)' },
                ]),
              },
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#f87171', type: 'dashed', width: 1 },
                label: {
                  show: true,
                  position: 'insideEndTop',
                  formatter: `GPU 熔断 ${gpuTripC}°C`,
                  color: '#f87171',
                  fontSize: 10,
                },
                data: [{ yAxis: gpuTripC }],
              },
            },
            {
              name: 'CPU 温度',
              type: 'line',
              smooth: 0.35,
              showSymbol: false,
              data: history.map((p) => p.cpuTemp),
              lineStyle: { width: 1.8, color: '#a78bfa' },
              itemStyle: { color: '#a78bfa' },
            },
            ...(hasRamTemp
              ? [
                  {
                    name: '内存条温度',
                    type: 'line',
                    smooth: 0.35,
                    showSymbol: false,
                    data: history.map((p) => p.ramTemp),
                    lineStyle: { width: 1.6, color: '#34d399' },
                    itemStyle: { color: '#34d399' },
                  },
                ]
              : []),
          ],
        },
        true
      );
    } else {
      chart.setOption(
        {
          animation: false,
          grid: { top: 24, left: 40, right: 42, bottom: 26 },
          tooltip: {
            trigger: 'axis',
            backgroundColor: tooltipBg,
            borderColor: tooltipBorder,
            borderWidth: 1,
            textStyle: { color: isDark ? '#f1f3f5' : '#111215', fontSize: 12 },
          },
          xAxis: {
            type: 'category',
            data: times,
            boundaryGap: false,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: textColor, fontSize: 10, interval: Math.max(1, Math.floor(times.length / 5)) },
          },
          yAxis: [
            {
              type: 'value',
              name: 'VRAM',
              nameTextStyle: { color: textColor, fontSize: 10, padding: [0, 0, 0, -16] },
              min: 0,
              max: 12,
              splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
              axisLabel: { color: textColor, fontSize: 10, formatter: '{value}G' },
            },
            {
              type: 'value',
              name: 'RAM',
              nameTextStyle: { color: textColor, fontSize: 10, padding: [0, -14, 0, 0] },
              min: 0,
              max: 64,
              interval: 16,
              splitLine: { show: false },
              axisLabel: { color: textColor, fontSize: 10, formatter: '{value}G' },
            },
          ],
          series: [
            {
              name: '显存占用 (12G)',
              type: 'line',
              yAxisIndex: 0,
              smooth: 0.3,
              showSymbol: false,
              data: history.map((p) => p.vramUsedGb),
              lineStyle: { width: 2.2, color: '#60a5fa' },
              itemStyle: { color: '#60a5fa' },
              areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: 'rgba(96,165,250,0.22)' },
                  { offset: 1, color: 'rgba(96,165,250,0.0)' },
                ]),
              },
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#fbbf24', type: 'dashed', width: 1 },
                label: {
                  show: true,
                  position: 'insideEndTop',
                  formatter: `安全线 ${vramSafeLimitGb}G`,
                  color: '#fbbf24',
                  fontSize: 10,
                },
                data: [{ yAxis: vramSafeLimitGb }],
              },
            },
            {
              name: '系统内存 (64G)',
              type: 'line',
              yAxisIndex: 1,
              smooth: 0.3,
              showSymbol: false,
              data: history.map((p) => p.ramUsedGb),
              lineStyle: { width: 1.8, color: '#34d399' },
              itemStyle: { color: '#34d399' },
            },
          ],
        },
        true
      );
    }
  }, [history, mode, theme, gpuTripC, vramSafeLimitGb]);

  return <div ref={containerRef} className="h-[220px] w-full" />;
};
