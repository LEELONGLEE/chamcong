import type { Route } from "./+types/home";
import { PayrollWorkspace } from "../components/PayrollWorkspace";

export function meta({}: Route.MetaArgs) {
	return [
		{ title: "Chấm Công & Lương Chuyên Cần" },
		{
			name: "description",
			content:
				"Hệ thống quản lý chấm công, theo dõi ngày nghỉ, đi trễ, về sớm và tính lương thưởng chuyên cần đồng bộ đa thiết bị.",
		},
	];
}

export default function Home() {
	return <PayrollWorkspace />;
}
