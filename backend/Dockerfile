FROM python:3.12-slim

WORKDIR /app

COPY requirements-runtime.lock .
RUN pip install --no-cache-dir --require-hashes --only-binary=:all: -r requirements-runtime.lock

COPY . .

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
