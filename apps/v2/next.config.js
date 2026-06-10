const path = require("path");

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: "/v2",
  output: "standalone",
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, "../.."),
};

module.exports = nextConfig;
