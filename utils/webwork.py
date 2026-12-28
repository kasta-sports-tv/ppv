import asyncio
import logging
import httpx

class Network:
    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    HTTP_S = asyncio.Semaphore(6)

    def __init__(self):
        self.client = httpx.AsyncClient(
            timeout=httpx.Timeout(20.0),
            follow_redirects=True,
            headers={"User-Agent": self.UA, "Accept-Language": "en-US,en;q=0.9"},
            http2=True,
        )

    async def request(self, url, url_num=None, log=None, **kwargs):
        logger = log or logging.getLogger("ppv")
        try:
            response = await self.client.get(url, **kwargs)
            response.raise_for_status()
            return response
        except httpx.HTTPError as exc:
            logger.warning("URL %s) Request failed for %s: %s", url_num or "-", url, exc)
            return None

    async def safe_process(self, fn, url_num, semaphore, timeout=35, timeout_return=None, log=None):
        logger = log or logging.getLogger("ppv")
        async with semaphore:
            try:
                return await asyncio.wait_for(fn(), timeout=timeout)
            except asyncio.TimeoutError:
                logger.warning("URL %s) Timed out after %ss", url_num, timeout)
            except Exception:
                logger.exception("URL %s) Unexpected processing error", url_num)
            return timeout_return

    async def close(self):
        await self.client.aclose()

network = Network()
