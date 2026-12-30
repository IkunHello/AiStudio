import * as echarts from 'echarts';
import React, { useEffect, useRef } from 'react';
import type { TelemetryPoint } from '../../types/protocol';

interface TelemetryChartProps {
  mode: 'activity' | 'temperature' | 'memory';
  history: TelemetryPoint[];
  theme: 'dark' | 'light';
  gpuTripC?: number;
  vramSafeLimitGb?: number;
  vramTotalGb?: number;
  ramTotalGb?: number;
  height?: number;
}

export const TelemetryChart: React.FC<TelemetryChartProps> = ({
  mode,
  history,
  theme,
  gpuTripC = 83,
  vramSafeLimitGb = 11.0,
  vramTotalGb = 12,
  ramTotalGb = 64,
  height = 220,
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
    const textColor = isDark ? '#8b909a' : '#8c919b';
    const gridColor = isDark ? 'rgba(255,255,255,0.055)' : 'rgba(17,19,24,0.055)';
    const surfaceBg = isDark ? '#17191e' : '#ffffff';
    const tooltipBg = isDark ? '#1d2026' : '#ffffff';
    const tooltipBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(17,19,24,0.08)';

    // Signature Monochrome Stacked Rounded-Pill Bar Chart (inspired by Reference Screenshot 1!)
    if (mode === 'activity') {
      const sampleCount = 12;
      const step = Math.max(1, Math.floor(history.length / sampleCount));
      const buckets: TelemetryPoint[] = [];
      for (let i = Math.max(0, history.length - sampleCount * step); i < history.length; i += step) {
        buckets.push(history[i]);
      }
      const trimmed = buckets.slice(-sampleCount);

      const labels = trimmed.map((p) => p.time);
      const aiLayer = trimmed.map((p) => Number(Math.max(0, p.vramUsedGb - 1.2).toFixed(2)));
      const extLayer = trimmed.map((p) => Number(Math.min(1.2, Math.max(0.5, p.vramUsedGb * 0.14)).toFixed(2)));
      const headLayer = trimmed.map((p) => Number(Math.max(0.4, (p.gpuUtil / 100) * 3.2).toFixed(2)));

      const cDark = isDark ? '#f3f4f6' : '#111317';
      const cMid = isDark ? '#8c94a3' : '#585c65';
      const cLight = isDark ? '#4d5466' : '#cfd2d8';

      chart.setOption(
        {
          animation: false,
          grid: { top: 14, left: 10, right: 10, bottom: 26, containLabel: false },
          tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'none' },
            backgroundColor: tooltipBg,
            borderColor: tooltipBorder,
            borderWidth: 1,
            textStyle: { color: isDark ? '#f2f3f5' : '#111317', fontSize: 12 },
          },
          xAxis: {
            type: 'category',
            data: labels,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: textColor, fontSize: 11, margin: 12 },
          },
          yAxis: {
            type: 'value',
            show: false,
            min: 0,
            max: 14,
          },
          series: [
            {
              name: 'AI 模型显存 (GB)',
              type: 'bar',
              stack: 'vram',
              barMaxWidth: 30,
              data: aiLayer,
              itemStyle: {
                color: cDark,
                borderRadius: [7, 7, 7, 7],
                borderColor: surfaceBg,
                borderWidth: 2,
              },
            },
            {
              name: '桌面与外部显存 (GB)',
              type: 'bar',
              stack: 'vram',
              barMaxWidth: 30,
              data: extLayer,
              itemStyle: {
                color: cMid,
                borderRadius: [7, 7, 7, 7],
                borderColor: surfaceBg,
                borderWidth: 2,
              },
            },
            {
              name: '算力活跃度指标',
              type: 'bar',
              stack: 'vram',
              barMaxWidth: 30,
              data: headLayer,
              itemStyle: {
                color: cLight,
                borderRadius: [7, 7, 7, 7],
                borderColor: surfaceBg,
                borderWidth: 2,
              },
            },
          ],
        },
        true
      );
      return;
    }

    const times = history.map((p) => p.time);

    if (mode === 'temperature') {
      const hasRamTemp = history.some((p) => p.ramTemp !== null);
      const line1 = isDark ? '#f3f4f6' : '#111317';
      const line2 = isDark ? '#9aa2b1' : '#6b7280';
      const line3 = isDark ? '#666e7e' : '#b4b9c2';

      chart.setOption(
        {
          animation: false,
          legend: {
            bottom: 0,
            icon: 'roundRect',
            itemWidth: 10,
            itemHeight: 3,
            textStyle: { color: textColor, fontSize: 10.5 },
          },
          grid: { top: 20, left: 36, right: 16, bottom: 44 },
          tooltip: {
            trigger: 'axis',
            backgroundColor: tooltipBg,
            borderColor: tooltipBorder,
            borderWidth: 1,
            textStyle: { color: isDark ? '#f2f3f5' : '#111317', fontSize: 12 },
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
              lineStyle: { width: 2.2, color: line1 },
              itemStyle: { color: line1 },
              areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: isDark ? 'rgba(243,244,246,0.14)' : 'rgba(17,19,24,0.08)' },
                  { offset: 1, color: 'rgba(17,19,24,0.00)' },
                ]),
              },
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#ef4444', type: 'dashed', width: 1 },
                label: {
                  show: true,
                  position: 'insideEndTop',
                  formatter: `熔断 ${gpuTripC}°C`,
                  color: '#ef4444',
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
              lineStyle: { width: 1.7, color: line2 },
              itemStyle: { color: line2 },
            },
            ...(hasRamTemp
              ? [
                  {
                    name: '内存条温度',
                    type: 'line',
                    smooth: 0.35,
                    showSymbol: false,
                    data: history.map((p) => p.ramTemp),
                    lineStyle: { width: 1.6, color: line3, type: 'solid' },
                    itemStyle: { color: line3 },
                  },
                ]
              : []),
          ],
        },
        true
      );
    } else {
      const line1 = isDark ? '#f3f4f6' : '#111317';
      const line2 = isDark ? '#9aa2b1' : '#8b909a';
      const vramAxisMax = Math.max(8, Math.ceil(vramTotalGb));
      const ramAxisMax = Math.max(16, Math.ceil(ramTotalGb / 4) * 4);
      const ramInterval = Math.max(4, Math.round(ramAxisMax / 4));

      chart.setOption(
        {
          animation: false,
          legend: {
            bottom: 0,
            icon: 'roundRect',
            itemWidth: 10,
            itemHeight: 3,
            textStyle: { color: textColor, fontSize: 10.5 },
          },
          grid: { top: 22, left: 38, right: 40, bottom: 44 },
          tooltip: {
            trigger: 'axis',
            backgroundColor: tooltipBg,
            borderColor: tooltipBorder,
            borderWidth: 1,
            textStyle: { color: isDark ? '#f2f3f5' : '#111317', fontSize: 12 },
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
              max: vramAxisMax,
              splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
              axisLabel: { color: textColor, fontSize: 10, formatter: '{value}G' },
            },
            {
              type: 'value',
              name: 'RAM',
              nameTextStyle: { color: textColor, fontSize: 10, padding: [0, -14, 0, 0] },
              min: 0,
              max: ramAxisMax,
              interval: ramInterval,
              splitLine: { show: false },
              axisLabel: { color: textColor, fontSize: 10, formatter: '{value}G' },
            },
          ],
          series: [
            {
              name: `显存占用 (${Math.round(vramTotalGb)}G)`,
              type: 'line',
              yAxisIndex: 0,
              smooth: 0.3,
              showSymbol: false,
              data: history.map((p) => p.vramUsedGb),
              lineStyle: { width: 2.2, color: line1 },
              itemStyle: { color: line1 },
              areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: isDark ? 'rgba(243,244,246,0.14)' : 'rgba(17,19,24,0.08)' },
                  { offset: 1, color: 'rgba(17,19,24,0.00)' },
                ]),
              },
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#ef4444', type: 'dashed', width: 1 },
                label: {
                  show: true,
                  position: 'insideEndTop',
                  formatter: `安全线 ${vramSafeLimitGb}G`,
                  color: '#ef4444',
                  fontSize: 10,
                },
                data: [{ yAxis: vramSafeLimitGb }],
              },
            },
            {
              name: `系统内存 (${Math.round(ramTotalGb)}G)`,
              type: 'line',
              yAxisIndex: 1,
              smooth: 0.3,
              showSymbol: false,
              data: history.map((p) => p.ramUsedGb),
              lineStyle: { width: 1.7, color: line2 },
              itemStyle: { color: line2 },
            },
          ],
        },
        true
      );
    }
  }, [history, mode, theme, gpuTripC, vramSafeLimitGb, vramTotalGb, ramTotalGb]);

  return <div ref={containerRef} style={{ height: `${height}px` }} className="w-full" />;
};
