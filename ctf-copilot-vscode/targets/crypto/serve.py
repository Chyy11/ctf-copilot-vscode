"""本地 Crypto 靶机文件服务器：仅监听 127.0.0.1，供 solve/ 脚本下载密文样本。"""
import sys
from functools import partial
from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

DIR = Path(__file__).resolve().parent
HOST = "127.0.0.1"
PORT = 8082


def main():
    if not (DIR / "ciphertext.bin").exists():
        sys.path.insert(0, str(DIR))
        import generate

        generate.main()

    handler = partial(SimpleHTTPRequestHandler, directory=str(DIR))
    server = HTTPServer((HOST, PORT), handler)
    print(f"[*] crypto target file server listening on http://{HOST}:{PORT}")
    server.serve_forever()


if __name__ == "__main__":
    main()
