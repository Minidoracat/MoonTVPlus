"""聽一段影片在說哪種語言。

POST /detect，內容是一段 MPEG-TS → {"lang": "zh", "p": 0.98}；沒有人聲是 {"lang": null, "p": 0}。
片源由網站抓好送進來，這裡不連網。
"""

import io
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import av
import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.vad import collect_chunks, get_speech_timestamps

RATE = 16000
MAX_BYTES = 32 * 1024 * 1024
MAX_SAMPLES = 30 * RATE
# 人聲太短只會亂猜
MIN_SPEECH = 3 * RATE

model = WhisperModel("/model", device="cpu", compute_type="int8", cpu_threads=4)
one_at_a_time = threading.Lock()


def decode(data: bytes) -> np.ndarray:
    parts: list[np.ndarray] = []
    total = 0
    # 有的來源把片段偽裝成 PNG，指定格式才會跳過前面那幾百個位元組
    with av.open(io.BytesIO(data), format="mpegts") as box:
        if not box.streams.audio:
            return np.zeros(0, np.float32)
        to_mono = av.AudioResampler(format="s16", layout="mono", rate=RATE)
        for packet in box.demux(audio=0):
            try:
                frames = packet.decode()
            except av.error.InvalidDataError:
                continue  # 從片中切下來的，頭尾常有半個音框
            for frame in frames:
                for out in to_mono.resample(frame):
                    parts.append(out.to_ndarray()[0])
                    total += parts[-1].size
            if total >= MAX_SAMPLES:
                break
    if not parts:
        return np.zeros(0, np.float32)
    return np.concatenate(parts).astype(np.float32) / 32768


def detect(data: bytes) -> dict:
    audio = decode(data)
    speech = get_speech_timestamps(audio) if audio.size else []
    if sum(one["end"] - one["start"] for one in speech) < MIN_SPEECH:
        return {"lang": None, "p": 0}
    chunks, _ = collect_chunks(audio, speech)
    lang, p, _ = model.detect_language(np.concatenate(chunks))
    return {"lang": lang, "p": round(float(p), 3)}


class Handler(BaseHTTPRequestHandler):
    timeout = 60

    def reply(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        self.reply(200 if self.path == "/health" else 404, {})

    def do_POST(self) -> None:
        size = int(self.headers.get("Content-Length") or 0)
        if self.path != "/detect" or not 0 < size <= MAX_BYTES:
            self.close_connection = True
            return self.reply(400, {"error": "bad request"})
        data = self.rfile.read(size)
        try:
            with one_at_a_time:
                found = detect(data)
        except av.error.FFmpegError as error:
            return self.reply(422, {"error": str(error)})
        self.reply(200, found)

    def log_message(self, *_args) -> None:
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
