import { useState, useEffect, useMemo } from "react";
import type { User } from "firebase/auth";
import type { Timestamp } from "firebase/firestore";
import {
	Plus,
	Search,
	AlertTriangle,
	CheckCircle2,
	Trash2,
	Edit3,
	Download,
	RefreshCw,
	Cloud,
	LogOut,
	LogIn,
	Copy,
	Check,
	X,
	SlidersHorizontal,
	UserPlus,
	FileSpreadsheet,
} from "lucide-react";
import {
	loadFirebaseClient,
	OperationType,
	handleFirestoreError,
	testConnection,
} from "../lib/firebase";

// Blueprint Validation Constants (Strictly synced with firebase-blueprint.json & firestore.rules)
export const BLUEPRINT_LIMITS = {
	EMPLOYEE_CODE_MAX: 32,
	EMPLOYEE_CODE_REGEX: /^[a-zA-Z0-9_\-]+$/,
	FULL_NAME_MAX: 120,
	BRANCH_MAX: 100,
	POSITION_MAX: 100,
	MONTH_KEY_REGEX: /^[0-9]{4}-[0-9]{2}$/,
	BASE_SALARY_MAX: 1000000000,
	TARGET_BONUS_MAX: 500000000,
	DAYS_MAX: 31,
	NOTES_MAX: 500,
	WORKSPACE_CODE_MAX: 64,
	WORKSPACE_CODE_REGEX: /^[a-zA-Z0-9_\-]+$/,
};

export interface EmployeeRecord {
	id: string;
	employeeCode: string;
	fullName: string;
	branch: string;
	position: string;
	monthKey: string;
	baseSalary: number;
	targetAttendanceBonus: number;
	standardWorkDays: number;
	leaveDays: number;
	lateDays: number;
	earlyLeaveDays: number;
	notes: string;
	workspaceCode: string;
	ownerId: string;
	createdAt?: Timestamp | null;
	updatedAt?: Timestamp | null;
}

export interface CalculatedPayroll {
	actualAttendanceBonus: number;
	isBonusEligible: boolean;
	actualWorkedDays: number;
	proRatedBaseSalary: number;
	lateAndEarlyPenalty: number;
	totalNetPay: number;
}

/**
 * Core Business Rule:
 * - Thưởng chuyên cần có điều kiện: Nghỉ phép trên 2 ngày (leaveDays > 2) thì KHÔNG có chuyên cần (0đ).
 * - Nếu nghỉ phép <= 2 ngày thì nhận đủ mức thưởng chuyên cần quy định.
 */
export function calculatePayroll(
	record: EmployeeRecord,
	lateEarlyPenaltyPerOccurrence: number = 0
): CalculatedPayroll {
	const isBonusEligible = record.leaveDays <= 2;
	const actualAttendanceBonus = isBonusEligible
		? record.targetAttendanceBonus
		: 0;
	const actualWorkedDays = Math.max(
		0,
		record.standardWorkDays - record.leaveDays
	);
	const lateAndEarlyPenalty =
		(record.lateDays + record.earlyLeaveDays) * lateEarlyPenaltyPerOccurrence;
	const totalNetPay = Math.max(
		0,
		record.baseSalary + actualAttendanceBonus - lateAndEarlyPenalty
	);

	return {
		actualAttendanceBonus,
		isBonusEligible,
		actualWorkedDays,
		proRatedBaseSalary: record.baseSalary,
		lateAndEarlyPenalty,
		totalNetPay,
	};
}

export function formatVND(amount: number): string {
	return new Intl.NumberFormat("vi-VN", {
		style: "currency",
		currency: "VND",
		maximumFractionDigits: 0,
	}).format(amount);
}

const DEFAULT_BRANCHES = [
	"Chi nhánh Quận 1 - TP.HCM",
	"Chi nhánh Tân Bình - TP.HCM",
	"Chi nhánh Thủ Đức - TP.HCM",
	"Chi nhánh Cầu Giấy - Hà Nội",
	"Chi nhánh Hải Châu - Đà Nẵng",
];

const DEFAULT_POSITIONS = [
	"Nhân viên bán hàng",
	"Chuyên viên kinh doanh",
	"Kế toán nội bộ",
	"Trưởng ca vận hành",
	"Kỹ thuật viên",
	"Quản lý chi nhánh",
];

const SAMPLE_EMPLOYEES: Omit<
	EmployeeRecord,
	"id" | "workspaceCode" | "ownerId" | "createdAt" | "updatedAt"
>[] = [
	{
		employeeCode: "NV-101",
		fullName: "Nguyễn Minh Tuấn",
		branch: "Chi nhánh Quận 1 - TP.HCM",
		position: "Trưởng ca vận hành",
		monthKey: "2026-12",
		baseSalary: 14500000,
		targetAttendanceBonus: 1200000,
		standardWorkDays: 26,
		leaveDays: 1,
		lateDays: 0,
		earlyLeaveDays: 0,
		notes: "Đi làm đầy đủ, nghỉ phép 1 ngày có báo trước.",
	},
	{
		employeeCode: "NV-102",
		fullName: "Trần Thị Thanh Thảo",
		branch: "Chi nhánh Quận 1 - TP.HCM",
		position: "Kế toán nội bộ",
		monthKey: "2026-12",
		baseSalary: 12000000,
		targetAttendanceBonus: 1000000,
		standardWorkDays: 26,
		leaveDays: 2,
		lateDays: 1,
		earlyLeaveDays: 0,
		notes: "Nghỉ 2 ngày đúng hạn định mức vẫn giữ thưởng chuyên cần.",
	},
	{
		employeeCode: "NV-103",
		fullName: "Lê Hoàng Nam",
		branch: "Chi nhánh Tân Bình - TP.HCM",
		position: "Chuyên viên kinh doanh",
		monthKey: "2026-12",
		baseSalary: 11000000,
		targetAttendanceBonus: 1000000,
		standardWorkDays: 26,
		leaveDays: 3.5,
		lateDays: 2,
		earlyLeaveDays: 1,
		notes: "Nghỉ phép 3.5 ngày (> 2 ngày nên không đạt thưởng chuyên cần).",
	},
	{
		employeeCode: "NV-104",
		fullName: "Phạm Ngọc Ánh",
		branch: "Chi nhánh Cầu Giấy - Hà Nội",
		position: "Nhân viên bán hàng",
		monthKey: "2026-12",
		baseSalary: 9500000,
		targetAttendanceBonus: 800000,
		standardWorkDays: 26,
		leaveDays: 0,
		lateDays: 0,
		earlyLeaveDays: 0,
		notes: "Chuyên cần xuất sắc, không nghỉ ngày nào.",
	},
	{
		employeeCode: "NV-105",
		fullName: "Đặng Quốc Bảo",
		branch: "Chi nhánh Thủ Đức - TP.HCM",
		position: "Kỹ thuật viên",
		monthKey: "2026-12",
		baseSalary: 13000000,
		targetAttendanceBonus: 1000000,
		standardWorkDays: 26,
		leaveDays: 4,
		lateDays: 3,
		earlyLeaveDays: 2,
		notes: "Nghỉ việc riêng 4 ngày, đi trễ 3 lần, về sớm 2 lần.",
	},
];

type ActiveSection = "bang-luong" | "cham-cong" | "tao-moi" | "dong-bo";

export function PayrollWorkspace() {
	const [activeSection, setActiveSection] =
		useState<ActiveSection>("bang-luong");
	const [user, setUser] = useState<User | null>(null);
	const [workspaceCode, setWorkspaceCode] = useState<string>("CONGTY-MACDINH");
	const [workspaceInput, setWorkspaceInput] =
		useState<string>("CONGTY-MACDINH");
	const [copiedCode, setCopiedCode] = useState(false);

	const [records, setRecords] = useState<EmployeeRecord[]>([]);
	const [loading, setLoading] = useState<boolean>(true);
	const [syncStatus, setSyncStatus] = useState<"connected" | "syncing" | "error">(
		"syncing"
	);
	const [statusBanner, setStatusBanner] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

	// Filters
	const [searchQuery, setSearchQuery] = useState<string>("");
	const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
	const [selectedMonth, setSelectedMonth] = useState<string>("2026-12");
	const [bonusFilter, setBonusFilter] = useState<
		"ALL" | "ELIGIBLE" | "LOST_BONUS"
	>("ALL");

	// Form state for create / edit
	const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
	const [formEmployeeCode, setFormEmployeeCode] = useState<string>("NV-106");
	const [formFullName, setFormFullName] = useState<string>("");
	const [formBranch, setFormBranch] = useState<string>(DEFAULT_BRANCHES[0]);
	const [formCustomBranch, setFormCustomBranch] = useState<string>("");
	const [formPosition, setFormPosition] = useState<string>(
		DEFAULT_POSITIONS[0]
	);
	const [formCustomPosition, setFormCustomPosition] = useState<string>("");
	const [formMonthKey, setFormMonthKey] = useState<string>("2026-12");
	const [formBaseSalary, setFormBaseSalary] = useState<string>("10000000");
	const [formTargetBonus, setFormTargetBonus] = useState<string>("1000000");
	const [formStandardDays, setFormStandardDays] = useState<string>("26");
	const [formLeaveDays, setFormLeaveDays] = useState<string>("0");
	const [formLateDays, setFormLateDays] = useState<string>("0");
	const [formEarlyLeaveDays, setFormEarlyLeaveDays] = useState<string>("0");
	const [formNotes, setFormNotes] = useState<string>("");
	const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

	// Detail modal for quick attendance adjustment
	const [selectedDetailRecord, setSelectedDetailRecord] =
		useState<EmployeeRecord | null>(null);

	// Load saved workspaceCode from localStorage and URL query param
	useEffect(() => {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		const urlWorkspace = params.get("ma_dong_bo");
		const savedWorkspace = window.localStorage.getItem("chamcong_workspace_code");

		const initialCode = (urlWorkspace || savedWorkspace || "CONGTY-MACDINH")
			.trim()
			.replace(/[^a-zA-Z0-9_\-]/g, "-")
			.slice(0, BLUEPRINT_LIMITS.WORKSPACE_CODE_MAX);

		if (initialCode) {
			setWorkspaceCode(initialCode);
			setWorkspaceInput(initialCode);
			window.localStorage.setItem("chamcong_workspace_code", initialCode);
		}

		testConnection();
	}, []);

	// Listen to Firebase Auth state (browser only)
	useEffect(() => {
		if (typeof window === "undefined") return;
		let unsubAuth: (() => void) | undefined;
		let cancelled = false;

		loadFirebaseClient().then(({ auth, authMod }) => {
			if (cancelled) return;
			unsubAuth = authMod.onAuthStateChanged(auth, (currentUser) => {
				setUser(currentUser);
			});
		});

		return () => {
			cancelled = true;
			if (unsubAuth) unsubAuth();
		};
	}, []);

	// Real-time Firestore listener by workspaceCode (browser only)
	useEffect(() => {
		if (typeof window === "undefined" || !workspaceCode) return;
		setLoading(true);
		setSyncStatus("syncing");

		let unsubscribe: (() => void) | undefined;
		let cancelled = false;

		loadFirebaseClient()
			.then(({ db, firestoreMod }) => {
				if (cancelled) return;
				const recordsRef = firestoreMod.collection(db, "employee_records");
				const q = firestoreMod.query(
					recordsRef,
					firestoreMod.where("workspaceCode", "==", workspaceCode)
				);

				unsubscribe = firestoreMod.onSnapshot(
					q,
					(snapshot) => {
						const loaded: EmployeeRecord[] = [];
						snapshot.forEach((docSnap) => {
							const data = docSnap.data();
							loaded.push({
								id: docSnap.id,
								employeeCode: String(data.employeeCode || ""),
								fullName: String(data.fullName || ""),
								branch: String(data.branch || ""),
								position: String(data.position || ""),
								monthKey: String(data.monthKey || "2026-12"),
								baseSalary: Number(data.baseSalary || 0),
								targetAttendanceBonus: Number(data.targetAttendanceBonus || 0),
								standardWorkDays: Number(data.standardWorkDays || 26),
								leaveDays: Number(data.leaveDays || 0),
								lateDays: Number(data.lateDays || 0),
								earlyLeaveDays: Number(data.earlyLeaveDays || 0),
								notes: String(data.notes || ""),
								workspaceCode: String(data.workspaceCode || workspaceCode),
								ownerId: String(data.ownerId || "shared"),
								createdAt: data.createdAt || null,
								updatedAt: data.updatedAt || null,
							});
						});

						loaded.sort((a, b) =>
							a.employeeCode.localeCompare(b.employeeCode, "vi")
						);
						setRecords(loaded);
						setLoading(false);
						setSyncStatus("connected");

						window.localStorage.setItem(
							`chamcong_backup_${workspaceCode}`,
							JSON.stringify(loaded)
						);
					},
					(error) => {
						setLoading(false);
						setSyncStatus("error");
						handleFirestoreError(error, OperationType.LIST, "employee_records");
					}
				);
			})
			.catch((err) => {
				console.error("Failed to initialize Firestore listener:", err);
				setLoading(false);
				setSyncStatus("error");
			});

		return () => {
			cancelled = true;
			if (unsubscribe) unsubscribe();
		};
	}, [workspaceCode]);

	const showNotification = (type: "success" | "error", text: string) => {
		setStatusBanner({ type, text });
		setTimeout(() => {
			setStatusBanner((prev) => (prev?.text === text ? null : prev));
		}, 4500);
	};

	// Available branches dynamically combined
	const branchesList = useMemo(() => {
		const set = new Set<string>(DEFAULT_BRANCHES);
		records.forEach((r) => {
			if (r.branch) set.add(r.branch);
		});
		return Array.from(set);
	}, [records]);

	// Filtered records
	const filteredRecords = useMemo(() => {
		return records.filter((rec) => {
			if (selectedMonth !== "ALL" && rec.monthKey !== selectedMonth) {
				return false;
			}
			if (selectedBranch !== "ALL" && rec.branch !== selectedBranch) {
				return false;
			}
			if (bonusFilter === "ELIGIBLE" && rec.leaveDays > 2) {
				return false;
			}
			if (bonusFilter === "LOST_BONUS" && rec.leaveDays <= 2) {
				return false;
			}
			if (searchQuery.trim()) {
				const q = searchQuery.toLowerCase().trim();
				const matched =
					rec.fullName.toLowerCase().includes(q) ||
					rec.employeeCode.toLowerCase().includes(q) ||
					rec.branch.toLowerCase().includes(q) ||
					rec.position.toLowerCase().includes(q);
				if (!matched) return false;
			}
			return true;
		});
	}, [records, selectedMonth, selectedBranch, bonusFilter, searchQuery]);

	// Aggregate metrics
	const summaryStats = useMemo(() => {
		let totalPayroll = 0;
		let totalBaseSalary = 0;
		let totalBonusPaid = 0;
		let eligibleCount = 0;
		let lostBonusCount = 0;
		let totalLeaveDays = 0;
		let totalLateDays = 0;
		let totalEarlyLeaveDays = 0;

		filteredRecords.forEach((rec) => {
			const calc = calculatePayroll(rec);
			totalBaseSalary += rec.baseSalary;
			totalBonusPaid += calc.actualAttendanceBonus;
			totalPayroll += calc.totalNetPay;
			if (calc.isBonusEligible) {
				eligibleCount += 1;
			} else {
				lostBonusCount += 1;
			}
			totalLeaveDays += rec.leaveDays;
			totalLateDays += rec.lateDays;
			totalEarlyLeaveDays += rec.earlyLeaveDays;
		});

		return {
			totalEmployees: filteredRecords.length,
			totalPayroll,
			totalBaseSalary,
			totalBonusPaid,
			eligibleCount,
			lostBonusCount,
			totalLeaveDays,
			totalLateDays,
			totalEarlyLeaveDays,
		};
	}, [filteredRecords]);

	const resetForm = () => {
		setEditingRecordId(null);
		const nextNum = records.length + 101;
		setFormEmployeeCode(`NV-${nextNum}`);
		setFormFullName("");
		setFormBranch(DEFAULT_BRANCHES[0]);
		setFormCustomBranch("");
		setFormPosition(DEFAULT_POSITIONS[0]);
		setFormCustomPosition("");
		setFormMonthKey(selectedMonth === "ALL" ? "2026-12" : selectedMonth);
		setFormBaseSalary("10000000");
		setFormTargetBonus("1000000");
		setFormStandardDays("26");
		setFormLeaveDays("0");
		setFormLateDays("0");
		setFormEarlyLeaveDays("0");
		setFormNotes("");
	};

	const openEditRecord = (rec: EmployeeRecord) => {
		setEditingRecordId(rec.id);
		setFormEmployeeCode(rec.employeeCode);
		setFormFullName(rec.fullName);
		if (DEFAULT_BRANCHES.includes(rec.branch)) {
			setFormBranch(rec.branch);
			setFormCustomBranch("");
		} else {
			setFormBranch("CUSTOM");
			setFormCustomBranch(rec.branch);
		}
		if (DEFAULT_POSITIONS.includes(rec.position)) {
			setFormPosition(rec.position);
			setFormCustomPosition("");
		} else {
			setFormPosition("CUSTOM");
			setFormCustomPosition(rec.position);
		}
		setFormMonthKey(rec.monthKey);
		setFormBaseSalary(String(rec.baseSalary));
		setFormTargetBonus(String(rec.targetAttendanceBonus));
		setFormStandardDays(String(rec.standardWorkDays));
		setFormLeaveDays(String(rec.leaveDays));
		setFormLateDays(String(rec.lateDays));
		setFormEarlyLeaveDays(String(rec.earlyLeaveDays));
		setFormNotes(rec.notes);
		setActiveSection("tao-moi");
	};

	const handleSaveEmployee = async (e: React.FormEvent) => {
		e.preventDefault();

		// Sanitize & Enforce Blueprint Boundaries
		const cleanCode = formEmployeeCode
			.trim()
			.replace(/[^a-zA-Z0-9_\-]/g, "-")
			.slice(0, BLUEPRINT_LIMITS.EMPLOYEE_CODE_MAX);
		const cleanName = formFullName
			.trim()
			.slice(0, BLUEPRINT_LIMITS.FULL_NAME_MAX);
		const finalBranch = (
			formBranch === "CUSTOM" ? formCustomBranch : formBranch
		)
			.trim()
			.slice(0, BLUEPRINT_LIMITS.BRANCH_MAX);
		const finalPosition = (
			formPosition === "CUSTOM" ? formCustomPosition : formPosition
		)
			.trim()
			.slice(0, BLUEPRINT_LIMITS.POSITION_MAX);
		const cleanMonth = BLUEPRINT_LIMITS.MONTH_KEY_REGEX.test(formMonthKey)
			? formMonthKey
			: "2026-12";

		const baseSalaryNum = Math.min(
			BLUEPRINT_LIMITS.BASE_SALARY_MAX,
			Math.max(0, Number(formBaseSalary) || 0)
		);
		const targetBonusNum = Math.min(
			BLUEPRINT_LIMITS.TARGET_BONUS_MAX,
			Math.max(0, Number(formTargetBonus) || 0)
		);
		const standardDaysNum = Math.min(
			BLUEPRINT_LIMITS.DAYS_MAX,
			Math.max(1, Number(formStandardDays) || 26)
		);
		const leaveDaysNum = Math.min(
			BLUEPRINT_LIMITS.DAYS_MAX,
			Math.max(0, Number(formLeaveDays) || 0)
		);
		const lateDaysNum = Math.min(
			BLUEPRINT_LIMITS.DAYS_MAX,
			Math.max(0, Math.round(Number(formLateDays) || 0))
		);
		const earlyLeaveDaysNum = Math.min(
			BLUEPRINT_LIMITS.DAYS_MAX,
			Math.max(0, Math.round(Number(formEarlyLeaveDays) || 0))
		);
		const cleanNotes = formNotes.trim().slice(0, BLUEPRINT_LIMITS.NOTES_MAX);

		if (!cleanCode || !BLUEPRINT_LIMITS.EMPLOYEE_CODE_REGEX.test(cleanCode)) {
			showNotification(
				"error",
				"Mã nhân viên chỉ gồm chữ, số, dấu gạch ngang (-) hoặc gạch dưới (_)."
			);
			return;
		}
		if (!cleanName) {
			showNotification("error", "Vui lòng nhập họ và tên nhân viên.");
			return;
		}
		if (!finalBranch) {
			showNotification("error", "Vui lòng chọn hoặc nhập chi nhánh làm việc.");
			return;
		}
		if (!finalPosition) {
			showNotification("error", "Vui lòng chọn hoặc nhập chức vụ.");
			return;
		}

		setIsSubmitting(true);

		try {
			const { db, firestoreMod } = await loadFirebaseClient();
			if (editingRecordId) {
				const docRef = firestoreMod.doc(
					db,
					"employee_records",
					editingRecordId
				);
				await firestoreMod.updateDoc(docRef, {
					employeeCode: cleanCode,
					fullName: cleanName,
					branch: finalBranch,
					position: finalPosition,
					monthKey: cleanMonth,
					baseSalary: baseSalaryNum,
					targetAttendanceBonus: targetBonusNum,
					standardWorkDays: standardDaysNum,
					leaveDays: leaveDaysNum,
					lateDays: lateDaysNum,
					earlyLeaveDays: earlyLeaveDaysNum,
					notes: cleanNotes,
					updatedAt: firestoreMod.serverTimestamp(),
				});
				showNotification(
					"success",
					`Đã cập nhật hồ sơ công của ${cleanName} và đồng bộ lên đám mây.`
				);
			} else {
				const safeId = `${workspaceCode}_${cleanMonth}_${cleanCode}_${Date.now()}`
					.replace(/[^a-zA-Z0-9_\-]/g, "_")
					.slice(0, 120);
				const docRef = firestoreMod.doc(db, "employee_records", safeId);
				await firestoreMod.setDoc(docRef, {
					employeeCode: cleanCode,
					fullName: cleanName,
					branch: finalBranch,
					position: finalPosition,
					monthKey: cleanMonth,
					baseSalary: baseSalaryNum,
					targetAttendanceBonus: targetBonusNum,
					standardWorkDays: standardDaysNum,
					leaveDays: leaveDaysNum,
					lateDays: lateDaysNum,
					earlyLeaveDays: earlyLeaveDaysNum,
					notes: cleanNotes,
					workspaceCode: workspaceCode,
					ownerId: user ? user.uid : "shared",
					createdAt: firestoreMod.serverTimestamp(),
					updatedAt: firestoreMod.serverTimestamp(),
				});
				showNotification(
					"success",
					`Đã thêm nhân viên ${cleanName} vào bảng tính công.`
				);
			}

			resetForm();
			setActiveSection("bang-luong");
		} catch (error) {
			handleFirestoreError(
				error,
				editingRecordId ? OperationType.UPDATE : OperationType.CREATE,
				editingRecordId
					? `employee_records/${editingRecordId}`
					: "employee_records"
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	// Quick step counter adjustment for Leave, Late, Early Leave days
	const handleQuickCounterAdjust = async (
		rec: EmployeeRecord,
		field: "leaveDays" | "lateDays" | "earlyLeaveDays",
		delta: number
	) => {
		const currentVal = rec[field];
		const nextVal = Math.min(
			BLUEPRINT_LIMITS.DAYS_MAX,
			Math.max(0, Number((currentVal + delta).toFixed(1)))
		);
		if (nextVal === currentVal) return;

		try {
			const { db, firestoreMod } = await loadFirebaseClient();
			const updatedPayload = {
				leaveDays: field === "leaveDays" ? nextVal : rec.leaveDays,
				lateDays: field === "lateDays" ? Math.round(nextVal) : rec.lateDays,
				earlyLeaveDays:
					field === "earlyLeaveDays" ? Math.round(nextVal) : rec.earlyLeaveDays,
				notes: rec.notes,
				updatedAt: firestoreMod.serverTimestamp(),
			};

			await firestoreMod.updateDoc(
				firestoreMod.doc(db, "employee_records", rec.id),
				updatedPayload
			);
			if (selectedDetailRecord && selectedDetailRecord.id === rec.id) {
				setSelectedDetailRecord({
					...selectedDetailRecord,
					leaveDays: updatedPayload.leaveDays,
					lateDays: updatedPayload.lateDays,
					earlyLeaveDays: updatedPayload.earlyLeaveDays,
				});
			}
		} catch (error) {
			handleFirestoreError(
				error,
				OperationType.UPDATE,
				`employee_records/${rec.id}`
			);
		}
	};

	const handleDeleteRecord = async (rec: EmployeeRecord) => {
		try {
			const { db, firestoreMod } = await loadFirebaseClient();
			await firestoreMod.deleteDoc(
				firestoreMod.doc(db, "employee_records", rec.id)
			);
			if (selectedDetailRecord?.id === rec.id) {
				setSelectedDetailRecord(null);
			}
			showNotification(
				"success",
				`Đã xóa hồ sơ chấm công của ${rec.fullName}.`
			);
		} catch (error) {
			handleFirestoreError(
				error,
				OperationType.DELETE,
				`employee_records/${rec.id}`
			);
		}
	};

	const handleSeedSampleData = async () => {
		setIsSubmitting(true);
		try {
			const { db, firestoreMod } = await loadFirebaseClient();
			for (const item of SAMPLE_EMPLOYEES) {
				const safeId = `${workspaceCode}_${item.monthKey}_${item.employeeCode}`
					.replace(/[^a-zA-Z0-9_\-]/g, "_")
					.slice(0, 120);
				await firestoreMod.setDoc(
					firestoreMod.doc(db, "employee_records", safeId),
					{
						...item,
						workspaceCode,
						ownerId: user ? user.uid : "shared",
						createdAt: firestoreMod.serverTimestamp(),
						updatedAt: firestoreMod.serverTimestamp(),
					}
				);
			}
			showNotification(
				"success",
				"Đã khởi tạo 5 hồ sơ nhân viên mẫu và đồng bộ lên hệ thống."
			);
		} catch (error) {
			handleFirestoreError(error, OperationType.CREATE, "employee_records");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleApplyWorkspaceCode = (e: React.FormEvent) => {
		e.preventDefault();
		const cleaned = workspaceInput
			.trim()
			.toUpperCase()
			.replace(/[^a-zA-Z0-9_\-]/g, "-")
			.slice(0, BLUEPRINT_LIMITS.WORKSPACE_CODE_MAX);

		if (!cleaned || !BLUEPRINT_LIMITS.WORKSPACE_CODE_REGEX.test(cleaned)) {
			showNotification(
				"error",
				"Mã đồng bộ chỉ được chứa chữ cái không dấu, chữ số và dấu gạch ngang (-)."
			);
			return;
		}

		setWorkspaceCode(cleaned);
		setWorkspaceInput(cleaned);
		if (typeof window !== "undefined") {
			window.localStorage.setItem("chamcong_workspace_code", cleaned);
			const url = new URL(window.location.href);
			url.searchParams.set("ma_dong_bo", cleaned);
			window.history.replaceState({}, "", url.toString());
		}
		showNotification(
			"success",
			`Đã chuyển sang không gian dữ liệu đồng bộ: ${cleaned}`
		);
	};

	const handleCopySyncLink = () => {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		url.searchParams.set("ma_dong_bo", workspaceCode);
		navigator.clipboard.writeText(url.toString());
		setCopiedCode(true);
		setTimeout(() => setCopiedCode(false), 2500);
	};

	const handleGoogleSignIn = async () => {
		try {
			const { auth, googleProvider, authMod } = await loadFirebaseClient();
			await authMod.signInWithPopup(auth, googleProvider);
			showNotification("success", "Đăng nhập tài khoản Google thành công.");
		} catch (error) {
			showNotification(
				"error",
				error instanceof Error
					? `Không thể đăng nhập: ${error.message}`
					: "Đăng nhập thất bại."
			);
		}
	};

	const handleGoogleSignOut = async () => {
		const { auth, authMod } = await loadFirebaseClient();
		await authMod.signOut(auth);
		showNotification("success", "Đã đăng xuất tài khoản.");
	};

	const handleExportCSV = () => {
		if (filteredRecords.length === 0) return;
		const headers = [
			"Mã NV",
			"Họ và Tên",
			"Chi Nhánh",
			"Chức Vụ",
			"Kỳ Lương",
			"Lương Cơ Bản (VND)",
			"Mức Thưởng Chuyên Cần (VND)",
			"Số Ngày Nghỉ Phép",
			"Số Ngày Đi Trễ",
			"Số Ngày Về Sớm",
			"Điều Kiện Chuyên Cần (<= 2 ngày nghỉ)",
			"Thưởng Chuyên Cần Thực Nhận (VND)",
			"Tổng Thực Lãnh (VND)",
			"Ghi Chú",
		];

		const rows = filteredRecords.map((rec) => {
			const calc = calculatePayroll(rec);
			return [
				rec.employeeCode,
				`"${rec.fullName.replace(/"/g, '""')}"`,
				`"${rec.branch.replace(/"/g, '""')}"`,
				`"${rec.position.replace(/"/g, '""')}"`,
				rec.monthKey,
				rec.baseSalary,
				rec.targetAttendanceBonus,
				rec.leaveDays,
				rec.lateDays,
				rec.earlyLeaveDays,
				calc.isBonusEligible ? "Đạt chuyên cần" : "Mất chuyên cần (>2 ngày)",
				calc.actualAttendanceBonus,
				calc.totalNetPay,
				`"${rec.notes.replace(/"/g, '""')}"`,
			].join(",");
		});

		const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
		const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `Bang_Tinh_Cong_${workspaceCode}_${selectedMonth}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	};

	// Live preview inside the Create/Edit form
	const formPreview = useMemo(() => {
		const leave = Math.max(0, Number(formLeaveDays) || 0);
		const late = Math.max(0, Number(formLateDays) || 0);
		const early = Math.max(0, Number(formEarlyLeaveDays) || 0);
		const base = Math.max(0, Number(formBaseSalary) || 0);
		const targetBonus = Math.max(0, Number(formTargetBonus) || 0);
		const isEligible = leave <= 2;
		const actualBonus = isEligible ? targetBonus : 0;
		const totalPay = base + actualBonus;
		return {
			leave,
			late,
			early,
			base,
			targetBonus,
			isEligible,
			actualBonus,
			totalPay,
		};
	}, [
		formLeaveDays,
		formLateDays,
		formEarlyLeaveDays,
		formBaseSalary,
		formTargetBonus,
	]);

	return (
		<div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
			{/* Top Bar Contract: 3 strict zones separated by gap-8 */}
			<header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
				{/* Zone 1: Single text element wordmark */}
				<a
					href="/"
					onClick={(e) => {
						e.preventDefault();
						setActiveSection("bang-luong");
					}}
					className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
					style={{ fontFamily: "var(--font-display)" }}
				>
					Chấm Công & Lương Chuyên Cần
				</a>

				{/* Zone 2: 4 concise single-line text navigation links */}
				<nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
					<button
						type="button"
						onClick={() => setActiveSection("bang-luong")}
						className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
							activeSection === "bang-luong"
								? "border-blue-600 text-slate-900 dark:text-white font-semibold"
								: "border-transparent hover:text-slate-900 dark:hover:text-white"
						}`}
					>
						Bảng Tính Công
					</button>
					<button
						type="button"
						onClick={() => setActiveSection("cham-cong")}
						className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
							activeSection === "cham-cong"
								? "border-blue-600 text-slate-900 dark:text-white font-semibold"
								: "border-transparent hover:text-slate-900 dark:hover:text-white"
						}`}
					>
						Nghỉ Phép · Đi Trễ · Về Sớm
					</button>
					<button
						type="button"
						onClick={() => {
							resetForm();
							setActiveSection("tao-moi");
						}}
						className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
							activeSection === "tao-moi"
								? "border-blue-600 text-slate-900 dark:text-white font-semibold"
								: "border-transparent hover:text-slate-900 dark:hover:text-white"
						}`}
					>
						Tạo Hồ Sơ Công
					</button>
					<button
						type="button"
						onClick={() => setActiveSection("dong-bo")}
						className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
							activeSection === "dong-bo"
								? "border-blue-600 text-slate-900 dark:text-white font-semibold"
								: "border-transparent hover:text-slate-900 dark:hover:text-white"
						}`}
					>
						Đồng Bộ Đa Thiết Bị
					</button>
				</nav>

				{/* Zone 3: 1 primary action */}
				<div className="flex items-center gap-3 shrink-0">
					<button
						type="button"
						onClick={() => {
							resetForm();
							setActiveSection("tao-moi");
						}}
						className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
					>
						<Plus className="w-4 h-4" />
						<span>Thêm Nhân Viên</span>
					</button>
				</div>
			</header>

			{/* Mobile Tab Bar */}
			<div className="flex md:hidden items-center justify-around border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-2 overflow-x-auto">
				<button
					type="button"
					onClick={() => setActiveSection("bang-luong")}
					className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
						activeSection === "bang-luong"
							? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-semibold"
							: "text-slate-600 dark:text-slate-400"
					}`}
				>
					Bảng Tính Công
				</button>
				<button
					type="button"
					onClick={() => setActiveSection("cham-cong")}
					className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
						activeSection === "cham-cong"
							? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-semibold"
							: "text-slate-600 dark:text-slate-400"
					}`}
				>
					Nghỉ · Trễ · Sớm
				</button>
				<button
					type="button"
					onClick={() => {
						resetForm();
						setActiveSection("tao-moi");
					}}
					className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
						activeSection === "tao-moi"
							? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-semibold"
							: "text-slate-600 dark:text-slate-400"
					}`}
				>
					Nhập Mới
				</button>
				<button
					type="button"
					onClick={() => setActiveSection("dong-bo")}
					className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
						activeSection === "dong-bo"
							? "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-semibold"
							: "text-slate-600 dark:text-slate-400"
					}`}
				>
					Đồng Bộ ({workspaceCode})
				</button>
			</div>

			{/* Workspace Context Strip & Cloud Sync Indicator */}
			<div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3">
				<div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-4">
					<div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
						<span className="font-medium text-slate-900 dark:text-slate-200">
							Mã đồng bộ máy trạm:
						</span>
						<code className="font-mono font-semibold text-blue-700 dark:text-blue-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded">
							{workspaceCode}
						</code>
						<span aria-hidden="true">·</span>
						<span>
							{syncStatus === "connected"
								? "Đã đồng bộ đám mây thời gian thực"
								: syncStatus === "syncing"
									? "Đang đồng bộ dữ liệu..."
									: "Lỗi kết nối đám mây"}
						</span>
						<span aria-hidden="true">·</span>
						<span>
							Quy tắc chuyên cần: Nghỉ phép &le; 2 ngày nhận đủ thưởng / Nghỉ
							&gt; 2 ngày không tính chuyên cần
						</span>
					</div>

					<div className="flex items-center gap-3">
						<button
							type="button"
							onClick={handleCopySyncLink}
							className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
						>
							{copiedCode ? (
								<>
									<Check className="w-3.5 h-3.5 text-emerald-600" />
									<span>Đã sao chép link đồng bộ</span>
								</>
							) : (
								<>
									<Copy className="w-3.5 h-3.5" />
									<span>Sao chép link mở trên máy khác</span>
								</>
							)}
						</button>
						<button
							type="button"
							onClick={() => setActiveSection("dong-bo")}
							className="px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
						>
							Đổi mã đồng bộ
						</button>
					</div>
				</div>
			</div>

			{/* Status Notification Banner */}
			{statusBanner && (
				<div className="max-w-[1360px] w-full mx-auto px-6 pt-4">
					<div
						className={`flex items-center justify-between gap-4 px-4 py-3 rounded-lg border text-sm ${
							statusBanner.type === "success"
								? "bg-emerald-50/80 border-emerald-200 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200"
								: "bg-red-50/80 border-red-200 text-red-900 dark:bg-red-950/50 dark:border-red-800 dark:text-red-200"
						}`}
					>
						<div className="flex items-center gap-2.5">
							{statusBanner.type === "success" ? (
								<CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
							) : (
								<AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
							)}
							<span>{statusBanner.text}</span>
						</div>
						<button
							type="button"
							onClick={() => setStatusBanner(null)}
							className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
						>
							<X className="w-4 h-4" />
						</button>
					</div>
				</div>
			)}

			{/* Main Workspace Viewport */}
			<main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8 space-y-8">
				{/* KPI Summary Row */}
				<section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
					<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
						<div className="text-xs font-medium text-slate-500 dark:text-slate-400">
							Tổng nhân sự kỳ {selectedMonth === "ALL" ? "tất cả" : selectedMonth}
						</div>
						<div className="mt-2 flex items-baseline justify-between">
							<span className="text-2xl font-bold tracking-tight font-mono tabular-nums text-slate-900 dark:text-white">
								{summaryStats.totalEmployees}
							</span>
							<span className="text-xs text-slate-500 dark:text-slate-400">
								{branchesList.length} chi nhánh
							</span>
						</div>
						<div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
							<span>Lương cơ bản cộng gộp:</span>
							<span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
								{formatVND(summaryStats.totalBaseSalary)}
							</span>
						</div>
					</div>

					<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
						<div className="text-xs font-medium text-slate-500 dark:text-slate-400">
							Thưởng chuyên cần (Nghỉ &le; 2 ngày)
						</div>
						<div className="mt-2 flex items-baseline justify-between">
							<span className="text-2xl font-bold tracking-tight font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
								{formatVND(summaryStats.totalBonusPaid)}
							</span>
						</div>
						<div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
							<span className="text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
								{summaryStats.eligibleCount} đạt thưởng
							</span>
							<span aria-hidden="true">·</span>
							<span className="text-amber-700 dark:text-amber-400 font-medium tabular-nums">
								{summaryStats.lostBonusCount} mất chuyên cần (&gt;2 ngày)
							</span>
						</div>
					</div>

					<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
						<div className="text-xs font-medium text-slate-500 dark:text-slate-400">
							Thống kê Ngày nghỉ · Đi trễ · Về sớm
						</div>
						<div className="mt-2 flex items-baseline gap-4 font-mono tabular-nums">
							<div>
								<span className="text-2xl font-bold text-slate-900 dark:text-white">
									{summaryStats.totalLeaveDays}
								</span>
								<span className="ml-1 text-xs text-slate-500">ngày nghỉ</span>
							</div>
							<span className="text-slate-300 dark:text-slate-700">/</span>
							<div>
								<span className="text-lg font-semibold text-amber-700 dark:text-amber-400">
									{summaryStats.totalLateDays}
								</span>
								<span className="ml-1 text-xs text-slate-500">trễ</span>
							</div>
							<span className="text-slate-300 dark:text-slate-700">/</span>
							<div>
								<span className="text-lg font-semibold text-amber-700 dark:text-amber-400">
									{summaryStats.totalEarlyLeaveDays}
								</span>
								<span className="ml-1 text-xs text-slate-500">sớm</span>
							</div>
						</div>
						<div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
							Bấm vào từng nhân viên để cộng/trừ nhanh số ngày
						</div>
					</div>

					<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
						<div className="text-xs font-medium text-slate-500 dark:text-slate-400">
							Tổng quỹ lương thực lãnh (Cơ bản + Chuyên cần)
						</div>
						<div className="mt-2 flex items-baseline justify-between">
							<span className="text-2xl font-bold tracking-tight font-mono tabular-nums text-blue-600 dark:text-blue-400">
								{formatVND(summaryStats.totalPayroll)}
							</span>
						</div>
						<div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
							<span>Trạng thái lưu trữ:</span>
							<span className="font-medium text-slate-700 dark:text-slate-300">
								Tự động lưu Cloud
							</span>
						</div>
					</div>
				</section>

				{/* VIEW 1 & 2: BẢNG TÍNH CÔNG OR THEO DÕI NGHỈ / TRỄ / SỚM */}
				{(activeSection === "bang-luong" || activeSection === "cham-cong") && (
					<section className="space-y-5">
						{/* Filter & Search Toolbar */}
						<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
							<div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
								<div className="relative flex-1 min-w-[220px] max-w-sm">
									<Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
									<input
										type="text"
										value={searchQuery}
										onChange={(e) => setSearchQuery(e.target.value)}
										placeholder="Tìm tên nhân viên, mã NV, chi nhánh, chức vụ..."
										className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
									/>
								</div>

								{/* Branch selector */}
								<select
									value={selectedBranch}
									onChange={(e) => setSelectedBranch(e.target.value)}
									aria-label="Lọc theo chi nhánh"
									className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
								>
									<option value="ALL">Tất cả chi nhánh</option>
									{branchesList.map((b) => (
										<option key={b} value={b}>
											{b}
										</option>
									))}
								</select>

								{/* Month selector */}
								<input
									type="month"
									value={selectedMonth === "ALL" ? "2026-12" : selectedMonth}
									onChange={(e) =>
										setSelectedMonth(e.target.value || "2026-12")
									}
									aria-label="Chọn kỳ lương tháng"
									className="px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
								/>
								{selectedMonth !== "ALL" && (
									<button
										type="button"
										onClick={() => setSelectedMonth("ALL")}
										className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white underline whitespace-nowrap shrink-0 cursor-pointer"
									>
										Xem mọi tháng
									</button>
								)}
							</div>

							{/* Interactive Segmented Control for Attendance Bonus Status */}
							<div className="flex flex-wrap items-center gap-2">
								<div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
									<button
										type="button"
										onClick={() => setBonusFilter("ALL")}
										className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
											bonusFilter === "ALL"
												? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
												: "text-slate-600 dark:text-slate-400 hover:text-slate-900"
										}`}
									>
										Tất cả ({records.length})
									</button>
									<button
										type="button"
										onClick={() => setBonusFilter("ELIGIBLE")}
										className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
											bonusFilter === "ELIGIBLE"
												? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs"
												: "text-slate-600 dark:text-slate-400 hover:text-slate-900"
										}`}
									>
										Đạt chuyên cần (&le; 2 ngày)
									</button>
									<button
										type="button"
										onClick={() => setBonusFilter("LOST_BONUS")}
										className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
											bonusFilter === "LOST_BONUS"
												? "bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs"
												: "text-slate-600 dark:text-slate-400 hover:text-slate-900"
										}`}
									>
										Mất chuyên cần (&gt; 2 ngày)
									</button>
								</div>

								<button
									type="button"
									onClick={handleExportCSV}
									disabled={filteredRecords.length === 0}
									className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
								>
									<Download className="w-3.5 h-3.5" />
									<span>Xuất Excel / CSV</span>
								</button>
							</div>
						</div>

						{/* Switcher between Payroll Table View and Dedicated Attendance View */}
						<div className="flex items-center justify-between">
							<div>
								<h2
									className="text-xl font-bold text-slate-900 dark:text-white"
									style={{ fontFamily: "var(--font-display)" }}
								>
									{activeSection === "bang-luong"
										? "Bảng Tính Lương & Thưởng Chuyên Cần Nhân Viên"
										: "Bảng Theo Dõi Số Ngày Nghỉ Phép · Đi Trễ · Về Sớm"}
								</h2>
								<p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
									{activeSection === "bang-luong"
										? "Hiển thị đầy đủ tên nhân viên, chi nhánh làm việc, chức vụ, lương cơ bản và tự động xét điều kiện thưởng chuyên cần."
										: "Điều chỉnh trực tiếp số ngày nghỉ phép, số lần đi trễ và về sớm. Nếu số ngày nghỉ phép vượt quá 2 ngày, hệ thống tự động trừ thưởng chuyên cần về 0đ."}
								</p>
							</div>

							<div className="hidden sm:flex items-center gap-2">
								<button
									type="button"
									onClick={() =>
										setActiveSection(
											activeSection === "bang-luong"
												? "cham-cong"
												: "bang-luong"
										)
									}
									className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
								>
									<SlidersHorizontal className="w-3.5 h-3.5" />
									<span>
										{activeSection === "bang-luong"
											? "Chuyển sang chế độ Chấm công nhanh"
											: "Chuyển sang Bảng tổng hợp lương"}
									</span>
								</button>
							</div>
						</div>

						{/* Loading State */}
						{loading ? (
							<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
								{[1, 2, 3, 4].map((n) => (
									<div
										key={n}
										className="h-11 bg-slate-100 dark:bg-slate-800/60 animate-pulse rounded-lg"
									/>
								))}
							</div>
						) : filteredRecords.length === 0 ? (
							/* Empty State */
							<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center max-w-2xl mx-auto my-4">
								<FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto mb-3" />
								<h3 className="text-base font-semibold text-slate-900 dark:text-white">
									Chưa có dữ liệu nhân viên trong danh sách hiện tại
								</h3>
								<p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">
									Bạn có thể tạo hồ sơ nhân viên mới hoặc nạp bộ dữ liệu mẫu
									(gồm cả trường hợp nghỉ &le; 2 ngày và nghỉ &gt; 2 ngày) để
									kiểm tra ngay công thức tính chuyên cần.
								</p>
								<div className="flex flex-wrap items-center justify-center gap-3">
									<button
										type="button"
										onClick={() => {
											resetForm();
											setActiveSection("tao-moi");
										}}
										className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
									>
										<UserPlus className="w-4 h-4" />
										<span>Tạo Hồ Sơ Nhân Viên Mới</span>
									</button>
									<button
										type="button"
										onClick={handleSeedSampleData}
										disabled={isSubmitting}
										className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
									>
										<RefreshCw
											className={`w-4 h-4 ${isSubmitting ? "animate-spin" : ""}`}
										/>
										<span>Nạp 5 Nhân Viên Mẫu Kiểm Thử</span>
									</button>
								</div>
							</div>
						) : activeSection === "bang-luong" ? (
							/* TABLE 1: Comprehensive Payroll & Attendance Bonus Table */
							<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
								<div className="overflow-x-auto">
									<table className="w-full text-left border-collapse">
										<thead>
											<tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 text-[12px] font-semibold text-slate-600 dark:text-slate-400">
												<th className="py-3.5 px-4 whitespace-nowrap">
													Nhân Viên
												</th>
												<th className="py-3.5 px-4 whitespace-nowrap">
													Chi Nhánh Làm Việc
												</th>
												<th className="py-3.5 px-4 whitespace-nowrap">
													Chức Vụ
												</th>
												<th className="py-3.5 px-4 text-right whitespace-nowrap">
													Lương Cơ Bản
												</th>
												<th className="py-3.5 px-4 text-center whitespace-nowrap">
													Nghỉ · Trễ · Sớm
												</th>
												<th className="py-3.5 px-4 text-right whitespace-nowrap">
													Thưởng Chuyên Cần
												</th>
												<th className="py-3.5 px-4 text-right whitespace-nowrap">
													Tổng Thực Lãnh
												</th>
												<th className="py-3.5 px-4 text-right whitespace-nowrap">
													Thao Tác
												</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-sm">
											{filteredRecords.map((rec) => {
												const calc = calculatePayroll(rec);
												return (
													<tr
														key={rec.id}
														className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
													>
														{/* Employee Name & Code */}
														<td className="py-3.5 px-4">
															<div className="font-semibold text-slate-900 dark:text-white">
																{rec.fullName}
															</div>
															<div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 font-mono">
																<span>{rec.employeeCode}</span>
																<span aria-hidden="true">·</span>
																<span>Kỳ {rec.monthKey}</span>
															</div>
														</td>

														{/* Branch */}
														<td className="py-3.5 px-4 text-slate-700 dark:text-slate-300">
															<div className="text-sm">{rec.branch}</div>
														</td>

														{/* Position */}
														<td className="py-3.5 px-4 text-slate-700 dark:text-slate-300">
															<div className="text-sm">{rec.position}</div>
														</td>

														{/* Base Salary */}
														<td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
															{formatVND(rec.baseSalary)}
														</td>

														{/* Attendance Summary: Leave / Late / Early Leave */}
														<td className="py-3.5 px-4 text-center">
															<button
																type="button"
																onClick={() => setSelectedDetailRecord(rec)}
																title="Bấm để xem và chỉnh nhanh ngày nghỉ, đi trễ, về sớm"
																className="inline-flex items-center gap-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 underline decoration-dotted underline-offset-4 cursor-pointer"
															>
																<span
																	className={
																		rec.leaveDays > 2
																			? "text-red-600 dark:text-red-400 font-semibold"
																			: "text-slate-800 dark:text-slate-200"
																	}
																>
																	Nghỉ {rec.leaveDays}
																</span>
																<span aria-hidden="true">·</span>
																<span
																	className={
																		rec.lateDays > 0
																			? "text-amber-700 dark:text-amber-400"
																			: ""
																	}
																>
																	Trễ {rec.lateDays}
																</span>
																<span aria-hidden="true">·</span>
																<span
																	className={
																		rec.earlyLeaveDays > 0
																			? "text-amber-700 dark:text-amber-400"
																			: ""
																	}
																>
																	Sớm {rec.earlyLeaveDays}
																</span>
															</button>
														</td>

														{/* Attendance Bonus with > 2 Leave Days Rule */}
														<td className="py-3.5 px-4 text-right whitespace-nowrap">
															{calc.isBonusEligible ? (
																<div>
																	<div className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
																		+{formatVND(calc.actualAttendanceBonus)}
																	</div>
																	<div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
																		Đạt chuyên cần (Nghỉ {rec.leaveDays}/2 ngày)
																	</div>
																</div>
															) : (
																<div>
																	<div className="font-mono tabular-nums font-semibold text-slate-400 dark:text-slate-500">
																		0 ₫
																	</div>
																	<div className="text-[11px] text-red-600 dark:text-red-400">
																		Mất chuyên cần do nghỉ {rec.leaveDays} ngày
																		(&gt; 2 ngày)
																	</div>
																</div>
															)}
														</td>

														{/* Total Net Pay */}
														<td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
															{formatVND(calc.totalNetPay)}
														</td>

														{/* Actions */}
														<td className="py-3.5 px-4 text-right whitespace-nowrap">
															<div className="inline-flex items-center gap-1">
																<button
																	type="button"
																	onClick={() => setSelectedDetailRecord(rec)}
																	className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
																>
																	Chấm công
																</button>
																<button
																	type="button"
																	onClick={() => openEditRecord(rec)}
																	aria-label={`Sửa ${rec.fullName}`}
																	className="p-1.5 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 rounded-md transition-colors cursor-pointer"
																>
																	<Edit3 className="w-4 h-4" />
																</button>
																<button
																	type="button"
																	onClick={() => handleDeleteRecord(rec)}
																	aria-label={`Xóa ${rec.fullName}`}
																	className="p-1.5 text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-md transition-colors cursor-pointer"
																>
																	<Trash2 className="w-4 h-4" />
																</button>
															</div>
														</td>
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
							</div>
						) : (
							/* TABLE 2: Dedicated Attendance Inspection & Direct Adjustment View (Nghỉ phép, Đi trễ, Về sớm) */
							<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
								<div className="overflow-x-auto">
									<table className="w-full text-left border-collapse">
										<thead>
											<tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 text-[12px] font-semibold text-slate-600 dark:text-slate-400">
												<th className="py-3.5 px-4 whitespace-nowrap">
													Nhân Viên & Chi Nhánh
												</th>
												<th className="py-3.5 px-4 text-center whitespace-nowrap">
													Công Thực Tế / Chuẩn
												</th>
												<th className="py-3.5 px-4 text-center whitespace-nowrap">
													Số Ngày Nghỉ Phép
												</th>
												<th className="py-3.5 px-4 text-center whitespace-nowrap">
													Số Ngày Đi Trễ
												</th>
												<th className="py-3.5 px-4 text-center whitespace-nowrap">
													Số Ngày Về Sớm
												</th>
												<th className="py-3.5 px-4 whitespace-nowrap">
													Kết Quả Xét Chuyên Cần
												</th>
												<th className="py-3.5 px-4 whitespace-nowrap">
													Ghi Chú Chấm Công
												</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-sm">
											{filteredRecords.map((rec) => {
												const calc = calculatePayroll(rec);
												return (
													<tr
														key={rec.id}
														className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
													>
														<td className="py-3.5 px-4">
															<div className="font-semibold text-slate-900 dark:text-white">
																{rec.fullName}
															</div>
															<div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
																{rec.branch} · {rec.position}
															</div>
														</td>

														<td className="py-3.5 px-4 text-center font-mono tabular-nums">
															<span className="font-semibold text-slate-900 dark:text-white">
																{calc.actualWorkedDays}
															</span>
															<span className="text-slate-400">
																/{rec.standardWorkDays} ngày
															</span>
														</td>

														{/* Leave Days Stepper */}
														<td className="py-3.5 px-4">
															<div className="flex items-center justify-center gap-2">
																<button
																	type="button"
																	onClick={() =>
																		handleQuickCounterAdjust(
																			rec,
																			"leaveDays",
																			-0.5
																		)
																	}
																	className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono font-bold cursor-pointer"
																	title="Giảm 0.5 ngày nghỉ"
																>
																	-
																</button>
																<span
																	className={`w-14 text-center font-mono tabular-nums font-bold ${
																		rec.leaveDays > 2
																			? "text-red-600 dark:text-red-400"
																			: "text-slate-900 dark:text-white"
																	}`}
																>
																	{rec.leaveDays} ngày
																</span>
																<button
																	type="button"
																	onClick={() =>
																		handleQuickCounterAdjust(
																			rec,
																			"leaveDays",
																			0.5
																		)
																	}
																	className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono font-bold cursor-pointer"
																	title="Tăng 0.5 ngày nghỉ"
																>
																	+
																</button>
															</div>
														</td>

														{/* Late Days Stepper */}
														<td className="py-3.5 px-4">
															<div className="flex items-center justify-center gap-2">
																<button
																	type="button"
																	onClick={() =>
																		handleQuickCounterAdjust(
																			rec,
																			"lateDays",
																			-1
																		)
																	}
																	className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono font-bold cursor-pointer"
																>
																	-
																</button>
																<span
																	className={`w-12 text-center font-mono tabular-nums font-semibold ${
																		rec.lateDays > 0
																			? "text-amber-700 dark:text-amber-400"
																			: "text-slate-700 dark:text-slate-300"
																	}`}
																>
																	{rec.lateDays} lần
																</span>
																<button
																	type="button"
																	onClick={() =>
																		handleQuickCounterAdjust(rec, "lateDays", 1)
																	}
																	className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono font-bold cursor-pointer"
																>
																	+
																</button>
															</div>
														</td>

														{/* Early Leave Days Stepper */}
														<td className="py-3.5 px-4">
															<div className="flex items-center justify-center gap-2">
																<button
																	type="button"
																	onClick={() =>
																		handleQuickCounterAdjust(
																			rec,
																			"earlyLeaveDays",
																			-1
																		)
																	}
																	className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono font-bold cursor-pointer"
																>
																	-
																</button>
																<span
																	className={`w-12 text-center font-mono tabular-nums font-semibold ${
																		rec.earlyLeaveDays > 0
																			? "text-amber-700 dark:text-amber-400"
																			: "text-slate-700 dark:text-slate-300"
																	}`}
																>
																	{rec.earlyLeaveDays} lần
																</span>
																<button
																	type="button"
																	onClick={() =>
																		handleQuickCounterAdjust(
																			rec,
																			"earlyLeaveDays",
																			1
																		)
																	}
																	className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono font-bold cursor-pointer"
																>
																	+
																</button>
															</div>
														</td>

														{/* Attendance Bonus Status */}
														<td className="py-3.5 px-4 whitespace-nowrap">
															{calc.isBonusEligible ? (
																<div className="text-xs">
																	<span className="font-semibold text-emerald-700 dark:text-emerald-400">
																		Đạt thưởng:{" "}
																		{formatVND(calc.actualAttendanceBonus)}
																	</span>
																	<div className="text-slate-500">
																		Còn được phép nghỉ tối đa{" "}
																		{Math.max(
																			0,
																			Number((2 - rec.leaveDays).toFixed(1))
																		)}{" "}
																		ngày
																	</div>
																</div>
															) : (
																<div className="text-xs">
																	<span className="font-semibold text-red-600 dark:text-red-400">
																		Không có chuyên cần (0 ₫)
																	</span>
																	<div className="text-slate-500">
																		Vượt định mức{" "}
																		{Number((rec.leaveDays - 2).toFixed(1))}{" "}
																		ngày nghỉ
																	</div>
																</div>
															)}
														</td>

														{/* Notes */}
														<td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-xs">
															<div className="truncate">
																{rec.notes || "Chưa có ghi chú"}
															</div>
															<button
																type="button"
																onClick={() => openEditRecord(rec)}
																className="text-blue-600 dark:text-blue-400 hover:underline mt-0.5 cursor-pointer"
															>
																Sửa chi tiết
															</button>
														</td>
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
							</div>
						)}
					</section>
				)}

				{/* VIEW 3: TẠO / CẬP NHẬT HỒ SƠ TÍNH CÔNG */}
				{activeSection === "tao-moi" && (
					<section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
						<div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
							<div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4 mb-6">
								<div>
									<h2
										className="text-xl font-bold text-slate-900 dark:text-white"
										style={{ fontFamily: "var(--font-display)" }}
									>
										{editingRecordId
											? "Cập Nhật Hồ Sơ Lương & Chấm Công"
											: "Tạo Hồ Sơ Tính Công Nhân Viên Mới"}
									</h2>
									<p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
										Nhập thông tin nhân viên, chi nhánh, chức vụ, lương cơ bản
										và số ngày nghỉ, đi trễ, về sớm. Dữ liệu tự động đồng bộ.
									</p>
								</div>
								{editingRecordId && (
									<button
										type="button"
										onClick={resetForm}
										className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
									>
										Chuyển sang Tạo mới
									</button>
								)}
							</div>

							<form onSubmit={handleSaveEmployee} className="space-y-6">
								{/* Group 1: Employee Identity & Branch */}
								<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
									<div>
										<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
											Mã nhân viên *
										</label>
										<input
											type="text"
											required
											maxLength={BLUEPRINT_LIMITS.EMPLOYEE_CODE_MAX}
											value={formEmployeeCode}
											onChange={(e) => setFormEmployeeCode(e.target.value)}
											placeholder="VD: NV-101"
											className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
										/>
									</div>

									<div className="sm:col-span-2">
										<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
											Họ và tên nhân viên *
										</label>
										<input
											type="text"
											required
											maxLength={BLUEPRINT_LIMITS.FULL_NAME_MAX}
											value={formFullName}
											onChange={(e) => setFormFullName(e.target.value)}
											placeholder="VD: Nguyễn Văn An"
											className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
										/>
									</div>
								</div>

								<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
									<div>
										<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
											Chi nhánh làm việc *
										</label>
										<select
											value={formBranch}
											onChange={(e) => setFormBranch(e.target.value)}
											className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
										>
											{DEFAULT_BRANCHES.map((b) => (
												<option key={b} value={b}>
													{b}
												</option>
											))}
											<option value="CUSTOM">+ Nhập tên chi nhánh khác...</option>
										</select>
										{formBranch === "CUSTOM" && (
											<input
												type="text"
												required
												maxLength={BLUEPRINT_LIMITS.BRANCH_MAX}
												value={formCustomBranch}
												onChange={(e) => setFormCustomBranch(e.target.value)}
												placeholder="Nhập tên chi nhánh..."
												className="mt-2 w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
										)}
									</div>

									<div>
										<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
											Chức vụ *
										</label>
										<select
											value={formPosition}
											onChange={(e) => setFormPosition(e.target.value)}
											className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
										>
											{DEFAULT_POSITIONS.map((p) => (
												<option key={p} value={p}>
													{p}
												</option>
											))}
											<option value="CUSTOM">+ Nhập chức vụ khác...</option>
										</select>
										{formPosition === "CUSTOM" && (
											<input
												type="text"
												required
												maxLength={BLUEPRINT_LIMITS.POSITION_MAX}
												value={formCustomPosition}
												onChange={(e) => setFormCustomPosition(e.target.value)}
												placeholder="Nhập chức vụ..."
												className="mt-2 w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
										)}
									</div>

									<div>
										<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
											Kỳ tính công (Tháng/Năm) *
										</label>
										<input
											type="month"
											required
											value={formMonthKey}
											onChange={(e) => setFormMonthKey(e.target.value)}
											className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
										/>
									</div>
								</div>

								{/* Group 2: Base Salary & Attendance Bonus Config */}
								<div className="pt-4 border-t border-slate-200 dark:border-slate-800">
									<h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
										Chế Độ Lương Cơ Bản & Định Mức Thưởng Chuyên Cần
									</h3>
									<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
										<div>
											<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
												Lương cơ bản (VNĐ/tháng) *
											</label>
											<input
												type="number"
												required
												min={0}
												max={BLUEPRINT_LIMITS.BASE_SALARY_MAX}
												step={100000}
												value={formBaseSalary}
												onChange={(e) => setFormBaseSalary(e.target.value)}
												className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
										</div>

										<div>
											<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
												Mức thưởng chuyên cần (VNĐ) *
											</label>
											<input
												type="number"
												required
												min={0}
												max={BLUEPRINT_LIMITS.TARGET_BONUS_MAX}
												step={50000}
												value={formTargetBonus}
												onChange={(e) => setFormTargetBonus(e.target.value)}
												className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
											<p className="text-[11px] text-slate-500 mt-1">
												Chỉ nhận khi số ngày nghỉ phép &le; 2 ngày.
											</p>
										</div>

										<div>
											<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
												Số ngày công chuẩn trong tháng
											</label>
											<input
												type="number"
												required
												min={1}
												max={31}
												value={formStandardDays}
												onChange={(e) => setFormStandardDays(e.target.value)}
												className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
										</div>
									</div>
								</div>

								{/* Group 3: Leave Days, Late Days, Early Leave Days */}
								<div className="pt-4 border-t border-slate-200 dark:border-slate-800">
									<h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
										Thống Kê Chấm Công: Ngày Nghỉ Phép · Ngày Đi Trễ · Ngày Về Sớm
									</h3>
									<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
										<div>
											<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
												Số ngày nghỉ phép (ngày)
											</label>
											<input
												type="number"
												required
												min={0}
												max={31}
												step={0.5}
												value={formLeaveDays}
												onChange={(e) => setFormLeaveDays(e.target.value)}
												className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
											<p
												className={`text-[11px] mt-1 font-medium ${
													Number(formLeaveDays) > 2
														? "text-red-600 dark:text-red-400"
														: "text-emerald-700 dark:text-emerald-400"
												}`}
											>
												{Number(formLeaveDays) > 2
													? "Nghỉ trên 2 ngày: Không được tính thưởng chuyên cần (0đ)"
													: "Nghỉ từ 2 ngày trở xuống: Đủ điều kiện nhận chuyên cần"}
											</p>
										</div>

										<div>
											<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
												Số ngày đi trễ (ngày/lần)
											</label>
											<input
												type="number"
												required
												min={0}
												max={31}
												step={1}
												value={formLateDays}
												onChange={(e) => setFormLateDays(e.target.value)}
												className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
										</div>

										<div>
											<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
												Số ngày về sớm (ngày/lần)
											</label>
											<input
												type="number"
												required
												min={0}
												max={31}
												step={1}
												value={formEarlyLeaveDays}
												onChange={(e) => setFormEarlyLeaveDays(e.target.value)}
												className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
											/>
										</div>
									</div>
								</div>

								{/* Notes */}
								<div>
									<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
										Ghi chú chi tiết ngày nghỉ / lý do đi trễ, về sớm
									</label>
									<textarea
										rows={3}
										maxLength={BLUEPRINT_LIMITS.NOTES_MAX}
										value={formNotes}
										onChange={(e) => setFormNotes(e.target.value)}
										placeholder="VD: Nghỉ phép ngày 12/12 có đơn xin phép; đi trễ 15 phút ngày 18/12..."
										className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
									/>
								</div>

								<div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
									<button
										type="button"
										onClick={() => {
											resetForm();
											setActiveSection("bang-luong");
										}}
										className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
									>
										Hủy bỏ
									</button>
									<button
										type="submit"
										disabled={isSubmitting}
										className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
									>
										<CheckCircle2 className="w-4 h-4" />
										<span>
											{isSubmitting
												? "Đang lưu & đồng bộ..."
												: editingRecordId
													? "Lưu Cập Nhật Hồ Sơ"
													: "Lưu & Đồng Bộ Nhân Viên"}
										</span>
									</button>
								</div>
							</form>
						</div>

						{/* Live Calculation Preview Card */}
						<div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
							<div>
								<h3
									className="text-base font-bold text-slate-900 dark:text-white"
									style={{ fontFamily: "var(--font-display)" }}
								>
									Phiếu Tạm Tính Lương & Chuyên Cần
								</h3>
								<p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
									Tự động kiểm tra điều kiện nghỉ phép &gt; 2 ngày
								</p>
							</div>

							<div className="space-y-3 text-sm border-t border-b border-slate-200 dark:border-slate-800 py-4">
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Họ và tên:</span>
									<span className="font-semibold text-slate-900 dark:text-white">
										{formFullName || "Chưa nhập tên"}
									</span>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Chi nhánh:</span>
									<span className="text-slate-800 dark:text-slate-200">
										{formBranch === "CUSTOM"
											? formCustomBranch || "Chưa nhập"
											: formBranch}
									</span>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Chức vụ:</span>
									<span className="text-slate-800 dark:text-slate-200">
										{formPosition === "CUSTOM"
											? formCustomPosition || "Chưa nhập"
											: formPosition}
									</span>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Lương cơ bản:</span>
									<span className="font-mono tabular-nums font-medium">
										{formatVND(formPreview.base)}
									</span>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-slate-500">
										Nghỉ phép / Đi trễ / Về sớm:
									</span>
									<span className="font-mono tabular-nums text-xs">
										{formPreview.leave} nghỉ · {formPreview.late} trễ ·{" "}
										{formPreview.early} sớm
									</span>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Xét thưởng chuyên cần:</span>
									{formPreview.isEligible ? (
										<span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
											+{formatVND(formPreview.actualBonus)}
										</span>
									) : (
										<span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
											0 ₫ (Nghỉ &gt; 2 ngày)
										</span>
									)}
								</div>
							</div>

							<div className="flex items-baseline justify-between">
								<span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
									Tổng lương thực nhận:
								</span>
								<span className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
									{formatVND(formPreview.totalPay)}
								</span>
							</div>

							<div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
								<div className="font-semibold text-slate-900 dark:text-slate-200">
									Quy định áp dụng tự động:
								</div>
								<p>
									1. Nghỉ phép từ 0 đến tối đa 2 ngày: Nhận 100% thưởng chuyên
									cần ({formatVND(formPreview.targetBonus)}).
								</p>
								<p>
									2. Nghỉ phép trên 2 ngày (từ 2.5 ngày trở lên): Mức thưởng
									chuyên cần tự động tính bằng 0 ₫.
								</p>
							</div>
						</div>
					</section>
				)}

				{/* VIEW 4: ĐỒNG BỘ ĐA THIẾT BỊ & TÀI KHOẢN */}
				{activeSection === "dong-bo" && (
					<section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
						<div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
							<div>
								<h2
									className="text-xl font-bold text-slate-900 dark:text-white"
									style={{ fontFamily: "var(--font-display)" }}
								>
									Đồng Bộ Dữ Liệu Giữa Các Máy Tính & Điện Thoại
								</h2>
								<p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
									Mọi dữ liệu chấm công được lưu trực tiếp trên cơ sở dữ liệu
									đám mây Cloud Firestore theo Mã Đồng Bộ chung của công ty/chi
									nhánh.
								</p>
							</div>

							<form onSubmit={handleApplyWorkspaceCode} className="space-y-4">
								<div>
									<label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
										Mã Đồng Bộ Công Ty / Chi Nhánh (Nhập giống nhau trên các máy
										khác)
									</label>
									<div className="flex flex-wrap sm:flex-nowrap gap-3">
										<input
											type="text"
											required
											maxLength={BLUEPRINT_LIMITS.WORKSPACE_CODE_MAX}
											value={workspaceInput}
											onChange={(e) =>
												setWorkspaceInput(e.target.value.toUpperCase())
											}
											placeholder="VD: CONGTY-ABC-2026"
											className="flex-1 px-3.5 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-blue-600"
										/>
										<button
											type="submit"
											className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
										>
											Kết Nối Mã Đồng Bộ
										</button>
									</div>
									<p className="text-xs text-slate-500 mt-2">
										Khi bạn mở trang web này trên máy tính khác hoặc điện thoại,
										chỉ cần nhập đúng mã{" "}
										<code className="font-mono font-semibold text-slate-900 dark:text-white">
											{workspaceCode}
										</code>{" "}
										(hoặc truy cập qua đường dẫn chia sẻ bên dưới), toàn bộ danh
										sách nhân viên và ngày công sẽ hiển thị giống hệt nhau theo
										thời gian thực.
									</p>
								</div>
							</form>

							<div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
								<div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
									Đường dẫn đồng bộ nhanh (mở trên máy khác là thấy ngay dữ
									liệu):
								</div>
								<div className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 rounded-lg">
									<code className="text-xs font-mono text-blue-600 dark:text-blue-400 truncate">
										{typeof window !== "undefined"
											? `${window.location.origin}/?ma_dong_bo=${workspaceCode}`
											: `/?ma_dong_bo=${workspaceCode}`}
									</code>
									<button
										type="button"
										onClick={handleCopySyncLink}
										className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded hover:bg-slate-200 shrink-0 cursor-pointer"
									>
										{copiedCode ? (
											<>
												<Check className="w-3.5 h-3.5 text-emerald-600" />
												<span>Đã chép</span>
											</>
										) : (
											<>
												<Copy className="w-3.5 h-3.5" />
												<span>Sao chép</span>
											</>
										)}
									</button>
								</div>
							</div>
						</div>

						{/* Optional Google Authentication Card */}
						<div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
							<div className="flex items-center justify-between">
								<div>
									<h3
										className="text-base font-bold text-slate-900 dark:text-white"
										style={{ fontFamily: "var(--font-display)" }}
									>
										Tài Khoản Quản Trị & Trạng Thái Cloud
									</h3>
									<p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
										Xác thực Google giúp gắn dấu vết người tạo hồ sơ
									</p>
								</div>
								<Cloud className="w-5 h-5 text-blue-600 dark:text-blue-400" />
							</div>

							<div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Trạng thái kết nối:</span>
									<span className="font-semibold text-emerald-700 dark:text-emerald-400">
										Đang trực tuyến (Cloud Firestore)
									</span>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Mã không gian hiện tại:</span>
									<span className="font-mono font-semibold">
										{workspaceCode}
									</span>
								</div>
								<div className="flex items-center justify-between">
									<span className="text-slate-500">Số hồ sơ đang lưu trữ:</span>
									<span className="font-mono font-semibold">
										{records.length} nhân viên
									</span>
								</div>
							</div>

							{user ? (
								<div className="flex items-center justify-between gap-3 pt-2">
									<div className="text-xs">
										<div className="font-semibold text-slate-900 dark:text-white">
											{user.displayName || user.email}
										</div>
										<div className="text-slate-500">{user.email}</div>
									</div>
									<button
										type="button"
										onClick={handleGoogleSignOut}
										className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
									>
										<LogOut className="w-3.5 h-3.5" />
										<span>Đăng xuất</span>
									</button>
								</div>
							) : (
								<div className="space-y-3 pt-2">
									<p className="text-xs text-slate-500 dark:text-slate-400">
										Bạn có thể sử dụng ngay bằng Mã Đồng Bộ ở trên hoặc đăng
										nhập Google để định danh tài khoản quản lý:
									</p>
									<button
										type="button"
										onClick={handleGoogleSignIn}
										className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-white bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
									>
										<LogIn className="w-4 h-4" />
										<span>Đăng nhập bằng Google</span>
									</button>
								</div>
							)}
						</div>
					</section>
				)}
			</main>

			{/* Modal xem & chỉnh nhanh Số ngày nghỉ, ngày trễ và về sớm của 1 nhân viên */}
			{selectedDetailRecord && (
				<div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
					<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-5 shadow-xl">
						<div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
							<div>
								<h3
									className="text-lg font-bold text-slate-900 dark:text-white"
									style={{ fontFamily: "var(--font-display)" }}
								>
									Chi Tiết Ngày Nghỉ · Đi Trễ · Về Sớm
								</h3>
								<p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
									{selectedDetailRecord.fullName} ({selectedDetailRecord.employeeCode})
									· {selectedDetailRecord.branch}
								</p>
							</div>
							<button
								type="button"
								onClick={() => setSelectedDetailRecord(null)}
								className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
							>
								<X className="w-5 h-5" />
							</button>
						</div>

						{(() => {
							const calc = calculatePayroll(selectedDetailRecord);
							return (
								<div className="space-y-4">
									<div className="grid grid-cols-3 gap-3">
										{/* Leave Days Card */}
										<div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center">
											<div className="text-xs text-slate-500">Ngày nghỉ phép</div>
											<div
												className={`text-2xl font-bold font-mono tabular-nums my-1.5 ${
													selectedDetailRecord.leaveDays > 2
														? "text-red-600 dark:text-red-400"
														: "text-slate-900 dark:text-white"
												}`}
											>
												{selectedDetailRecord.leaveDays}
											</div>
											<div className="flex items-center justify-center gap-2">
												<button
													type="button"
													onClick={() =>
														handleQuickCounterAdjust(
															selectedDetailRecord,
															"leaveDays",
															-0.5
														)
													}
													className="px-2.5 py-1 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 cursor-pointer"
												>
													-0.5
												</button>
												<button
													type="button"
													onClick={() =>
														handleQuickCounterAdjust(
															selectedDetailRecord,
															"leaveDays",
															0.5
														)
													}
													className="px-2.5 py-1 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 cursor-pointer"
												>
													+0.5
												</button>
											</div>
										</div>

										{/* Late Days Card */}
										<div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center">
											<div className="text-xs text-slate-500">Ngày đi trễ</div>
											<div className="text-2xl font-bold font-mono tabular-nums my-1.5 text-amber-700 dark:text-amber-400">
												{selectedDetailRecord.lateDays}
											</div>
											<div className="flex items-center justify-center gap-2">
												<button
													type="button"
													onClick={() =>
														handleQuickCounterAdjust(
															selectedDetailRecord,
															"lateDays",
															-1
														)
													}
													className="px-2.5 py-1 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 cursor-pointer"
												>
													-1
												</button>
												<button
													type="button"
													onClick={() =>
														handleQuickCounterAdjust(
															selectedDetailRecord,
															"lateDays",
															1
														)
													}
													className="px-2.5 py-1 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 cursor-pointer"
												>
													+1
												</button>
											</div>
										</div>

										{/* Early Leave Days Card */}
										<div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center">
											<div className="text-xs text-slate-500">Ngày về sớm</div>
											<div className="text-2xl font-bold font-mono tabular-nums my-1.5 text-amber-700 dark:text-amber-400">
												{selectedDetailRecord.earlyLeaveDays}
											</div>
											<div className="flex items-center justify-center gap-2">
												<button
													type="button"
													onClick={() =>
														handleQuickCounterAdjust(
															selectedDetailRecord,
															"earlyLeaveDays",
															-1
														)
													}
													className="px-2.5 py-1 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 cursor-pointer"
												>
													-1
												</button>
												<button
													type="button"
													onClick={() =>
														handleQuickCounterAdjust(
															selectedDetailRecord,
															"earlyLeaveDays",
															1
														)
													}
													className="px-2.5 py-1 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 cursor-pointer"
												>
													+1
												</button>
											</div>
										</div>
									</div>

									<div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
										<div className="flex items-center justify-between">
											<span className="text-slate-500">Chức vụ:</span>
											<span className="font-medium">
												{selectedDetailRecord.position}
											</span>
										</div>
										<div className="flex items-center justify-between">
											<span className="text-slate-500">Lương cơ bản:</span>
											<span className="font-mono tabular-nums font-medium">
												{formatVND(selectedDetailRecord.baseSalary)}
											</span>
										</div>
										<div className="flex items-center justify-between">
											<span className="text-slate-500">
												Thưởng chuyên cần thực nhận:
											</span>
											{calc.isBonusEligible ? (
												<span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
													+{formatVND(calc.actualAttendanceBonus)} (Đạt điều
													kiện &le; 2 ngày nghỉ)
												</span>
											) : (
												<span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
													0 ₫ (Không đạt do nghỉ {selectedDetailRecord.leaveDays}{" "}
													ngày &gt; 2 ngày)
												</span>
											)}
										</div>
										<div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
											<span className="font-semibold">Tổng thực lãnh:</span>
											<span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
												{formatVND(calc.totalNetPay)}
											</span>
										</div>
									</div>

									{selectedDetailRecord.notes && (
										<div className="text-xs text-slate-600 dark:text-slate-400">
											<span className="font-semibold">Ghi chú: </span>
											{selectedDetailRecord.notes}
										</div>
									)}
								</div>
							);
						})()}

						<div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
							<button
								type="button"
								onClick={() => {
									const rec = selectedDetailRecord;
									setSelectedDetailRecord(null);
									openEditRecord(rec);
								}}
								className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
							>
								Chỉnh sửa toàn bộ thông tin hồ sơ
							</button>
							<button
								type="button"
								onClick={() => setSelectedDetailRecord(null)}
								className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 rounded-lg cursor-pointer"
							>
								Đóng
							</button>
						</div>
					</div>
				</div>
			)}

			{/* Quiet Footer */}
			<footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
				<div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-4">
					<span>
						Hệ thống Tính Công & Lương Chuyên Cần · Đồng bộ dữ liệu thời gian
						thực qua Cloud Firestore
					</span>
					<span>
						Điều kiện chuyên cần: Nghỉ phép &gt; 2 ngày không tính thưởng chuyên
						cần
					</span>
				</div>
			</footer>
		</div>
	);
}
