FROM node:20-alpine

WORKDIR /app

# Copy application files
COPY package.json server.js index.html styles.css tesseract.min.js ./
COPY server/ ./server/
COPY views/ ./views/
COPY js/ ./js/
COPY memefocus/sample-brainrot-clips/ ./memefocus/sample-brainrot-clips/
COPY data/ ./data/

# Port & Persistence Volume
EXPOSE 3000
VOLUME ["/app/data"]

# Run with zero external dependencies
CMD ["node", "server.js"]
