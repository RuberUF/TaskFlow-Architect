FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /srv
RUN useradd --system --no-create-home --shell /usr/sbin/nologin worker
COPY requirements.txt constraints.txt ./
RUN pip install --no-cache-dir --disable-pip-version-check -r requirements.txt
COPY app ./app
USER worker
EXPOSE 8000
CMD ["python", "-m", "app"]
