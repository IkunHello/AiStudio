import asyncio
from contextlib import asynccontextmanager
from typing import AsyncIterator


class GpuMutexManager:
    """
    Global exclusive GPU lock for the RTX 4070 Ti 12GB host.
    Prevents concurrent ComfyUI / Hunyuan3D / Brush 3DGS / Ollama collisions.
    """

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self.active_task_id: str | None = None
        self.active_task_name: str | None = None

    @property
    def is_locked(self) -> bool:
        return self._lock.locked()

    @asynccontextmanager
    async def acquire(self, task_id: str, task_name: str) -> AsyncIterator[None]:
        async with self._lock:
            self.active_task_id = task_id
            self.active_task_name = task_name
            try:
                yield
            finally:
                self.active_task_id = None
                self.active_task_name = None


gpu_mutex = GpuMutexManager()
