import firebaseConfig from "../../firebase-applet-config.json";

export enum OperationType {
	CREATE = "create",
	UPDATE = "update",
	DELETE = "delete",
	LIST = "list",
	GET = "get",
	WRITE = "write",
}

export interface FirestoreErrorInfo {
	error: string;
	operationType: OperationType;
	path: string | null;
	authInfo: {
		userId?: string | null;
		email?: string | null;
		emailVerified?: boolean | null;
		isAnonymous?: boolean | null;
		tenantId?: string | null;
		providerInfo?: {
			providerId?: string | null;
			email?: string | null;
		}[];
	};
}

// Dynamic client-only bundle cache so Firebase / Protobuf is NEVER imported in Cloudflare Workers SSR isolate
let firebaseClientPromise: Promise<{
	db: import("firebase/firestore").Firestore;
	auth: import("firebase/auth").Auth;
	googleProvider: import("firebase/auth").GoogleAuthProvider;
	firestoreMod: typeof import("firebase/firestore");
	authMod: typeof import("firebase/auth");
}> | null = null;

let activeAuthRef: import("firebase/auth").Auth | null = null;

export async function loadFirebaseClient() {
	if (typeof window === "undefined") {
		throw new Error("Firebase client SDK can only be loaded in the browser.");
	}
	if (!firebaseClientPromise) {
		firebaseClientPromise = (async () => {
			const [appMod, firestoreMod, authMod] = await Promise.all([
				import("firebase/app"),
				import("firebase/firestore"),
				import("firebase/auth"),
			]);

			const app =
				appMod.getApps().length === 0
					? appMod.initializeApp(firebaseConfig)
					: appMod.getApp();

			const db = firestoreMod.getFirestore(
				app,
				firebaseConfig.firestoreDatabaseId
			);
			const auth = authMod.getAuth(app);
			const googleProvider = new authMod.GoogleAuthProvider();
			activeAuthRef = auth;

			return { db, auth, googleProvider, firestoreMod, authMod };
		})();
	}
	return firebaseClientPromise;
}

export function handleFirestoreError(
	error: unknown,
	operationType: OperationType,
	path: string | null
): never {
	const currentUser = activeAuthRef?.currentUser;
	const errInfo: FirestoreErrorInfo = {
		error: error instanceof Error ? error.message : String(error),
		authInfo: {
			userId: currentUser?.uid ?? null,
			email: currentUser?.email ?? null,
			emailVerified: currentUser?.emailVerified ?? null,
			isAnonymous: currentUser?.isAnonymous ?? null,
			tenantId: currentUser?.tenantId ?? null,
			providerInfo:
				currentUser?.providerData?.map((provider) => ({
					providerId: provider.providerId,
					email: provider.email,
				})) || [],
		},
		operationType,
		path,
	};
	console.error("Firestore Error: ", JSON.stringify(errInfo));
	throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
	if (typeof window === "undefined") return true;
	if (connectionTested) return true;
	connectionTested = true;
	try {
		const { db, firestoreMod } = await loadFirebaseClient();
		await firestoreMod.getDocFromServer(
			firestoreMod.doc(db, "test", "connection")
		);
		return true;
	} catch (error) {
		if (
			error instanceof Error &&
			error.message.includes("the client is offline")
		) {
			console.error("Please check your Firebase configuration.");
			return false;
		}
		return true;
	}
}
