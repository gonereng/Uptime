import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["postgres", "nodemailer"],
  poweredByHeader: false,
};

export default nextConfig;
