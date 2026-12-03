import {
	isRouteErrorResponse,
	Links,
	Meta,
	Outlet,
	Scripts,
	ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";

export const links: Route.LinksFunction = () => [
	{ rel: "preconnect", href: "https://fonts.googleapis.com" },
	{
		rel: "preconnect",
		href: "https://fonts.gstatic.com",
		crossOrigin: "anonymous",
	},
	{
		rel: "stylesheet",
		href: "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap",
	},
];

export function Layout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="vi">
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<title>Chấm Công & Lương Chuyên Cần</title>
				<meta
					name="description"
					content="Hệ thống quản lý chấm công, theo dõi ngày nghỉ, đi trễ, về sớm và tính lương thưởng chuyên cần đồng bộ đa thiết bị."
				/>
				<meta property="og:title" content="Chấm Công & Lương Chuyên Cần" />
				<meta
					property="og:description"
					content="Hệ thống quản lý chấm công, theo dõi ngày nghỉ, đi trễ, về sớm và tính lương thưởng chuyên cần đồng bộ đa thiết bị."
				/>
				<Meta />
				<Links />
			</head>
			<body>
				{children}
				<ScrollRestoration />
				<Scripts />
			</body>
		</html>
	);
}

export default function App() {
	return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
	let message = "Đã xảy ra lỗi hệ thống";
	let details = "Không thể tải dữ liệu bảng chấm công. Vui lòng thử lại.";
	let stack: string | undefined;

	if (isRouteErrorResponse(error)) {
		message = error.status === 404 ? "404 - Không tìm thấy trang" : "Lỗi truy cập";
		details =
			error.status === 404
				? "Trang bạn yêu cầu không tồn tại."
				: error.statusText || details;
	} else if (error && error instanceof Error) {
		details = error.message;
		stack = error.stack;
	}

	return (
		<main className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
			<div className="max-w-xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
				<h1 className="text-lg font-semibold text-red-600 dark:text-red-400 mb-2">
					{message}
				</h1>
				<p className="text-sm text-slate-600 dark:text-slate-300 break-words mb-4">
					{details}
				</p>
				{stack && (
					<pre className="w-full p-3 bg-slate-100 dark:bg-slate-950 rounded-lg text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">
						<code>{stack}</code>
					</pre>
				)}
			</div>
		</main>
	);
}
