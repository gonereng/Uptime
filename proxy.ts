import { NextResponse, type NextRequest } from "next/server";

const appHost = (() => {
  try {
    return new URL(process.env.APP_URL ?? "http://localhost:3000").hostname;
  } catch {
    return "localhost";
  }
})();

/**
 * Requests for a customer's custom domain (status.customer.de → our server) are served
 * their status page. Everything else is the normal app.
 */
export function proxy(req: NextRequest) {
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (!host || host === appHost || host === "localhost" || host === "127.0.0.1" || /^[\d.]+$/.test(host)) {
    return NextResponse.next();
  }
  const { pathname } = req.nextUrl;
  if (pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = `/d/${encodeURIComponent(host)}`;
    return NextResponse.rewrite(url);
  }
  // shared resources work on custom domains; anything else goes to the main app
  if (pathname.startsWith("/api/") || pathname === "/datenschutz" || pathname === "/impressum") {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL(pathname + req.nextUrl.search, process.env.APP_URL ?? "http://localhost:3000"));
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};
