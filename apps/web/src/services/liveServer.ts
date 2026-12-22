/**
 * Phase 2 Backend Contract Reference (REST + WebSocket Client)
 *
 * When the Windows FastAPI + LibreHardwareMonitor + NVML backend is deployed
 * (either on LAN or behind a Cloud Relay), the Web Cloud Platform binds to these
 * exact endpoints with zero UI changes.
 */

export interface BackendEndpointContract {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'WS';
  path: string;
  purpose: string;
  status: 'contract-ready' | 'phase-2';
}

export const BACKEND_API_CONTRACTS: BackendEndpointContract[] = [
  {
    method: 'WS',
    path: '/ws/live',
    purpose: '1 秒级实时推送 GPU/CPU/DDR5 温度、四段显存占用、外部进程雷达与任务进度',
    status: 'contract-ready',
  },
  {
    method: 'POST',
    path: '/api/v1/guard/check',
    purpose: '任务与模型加载的事前性能风险硬门禁评估（防爆显存 / 防过热 / 外部进程扣减）',
    status: 'contract-ready',
  },
  {
    method: 'PATCH',
    path: '/api/v1/guard/policy',
    purpose: '动态调整显存安全垫、温度滞回熔断线、游戏防打扰与串行排队策略',
    status: 'contract-ready',
  },
  {
    method: 'GET',
    path: '/api/v1/models',
    purpose: '拉取主机已登记模型、显存驻留状态与历史实测峰值校准数据',
    status: 'contract-ready',
  },
  {
    method: 'POST',
    path: '/api/v1/models/{id}/unload',
    purpose: '下发显存强清指令（Ollama keep_alive=0 / ComfyUI /free）',
    status: 'contract-ready',
  },
  {
    method: 'POST',
    path: '/api/v1/tasks',
    purpose: '提交生图 / 生视频 / 音频异步任务，服务端二次过门禁锁并归档成品',
    status: 'contract-ready',
  },
  {
    method: 'POST',
    path: '/api/v1/emergency-stop',
    purpose: '全局紧急停止（Kill Switch），立即中止在途推理并清空所有驻留显存',
    status: 'contract-ready',
  },
  {
    method: 'POST',
    path: '/v1/chat/completions',
    purpose: '标准 OpenAI 兼容流式对话接口（带 Resource Guard 保护，供 IDE / Open WebUI 直连）',
    status: 'contract-ready',
  },
];
