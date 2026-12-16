# ---- MongoDB image ----
# 8.0.30 or newer is required (Linux kernel issue SERVER-121912); 8.0 gives the latest patch.
FROM mongo:8.0

# Files in this folder run once, only when the data directory is empty (first start).
# A .js file is used instead of a .sh file to avoid Windows line-ending problems.
COPY init-app-user.js /docker-entrypoint-initdb.d/init-app-user.js
