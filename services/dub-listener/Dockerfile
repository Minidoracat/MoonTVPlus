FROM python:3.12-slim

RUN pip install --no-cache-dir faster-whisper==1.2.1 av==18.1.1

# 模型放進映像檔：執行時這個容器不能連外
RUN python -c "from faster_whisper.utils import download_model; \
download_model('tiny', output_dir='/model', revision='d90ca5fe260221311c53c58e660288d3deb8d356')" \
  && rm -rf /root/.cache

COPY server.py /server.py
USER nobody
EXPOSE 8000
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"
CMD ["python", "/server.py"]
