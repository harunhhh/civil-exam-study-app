"""APIの内容をHTMLとして解釈させないための補助ヘッダー。"""

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["Referrer-Policy"] = "same-origin"
                content_type = headers.get("content-type", "").split(";", 1)[0].lower()
                if content_type == "application/json" or content_type.startswith("image/"):
                    headers["Content-Security-Policy"] = (
                        "default-src 'none'; base-uri 'none'; frame-ancestors 'none'"
                    )
                # Swagger/RedocのHTMLにはこのAPI用CSPを付けない。
                # フロントのHTMLには配信サーバー側で専用のCSPを設定する。
            await send(message)

        await self.app(scope, receive, send_with_headers)
