FROM denoland/deno:2.2.12
WORKDIR /app
COPY deno.json ./
COPY index.ts ./
USER deno
EXPOSE 8080
CMD ["task", "start"]
