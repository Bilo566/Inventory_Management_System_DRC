import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { AuthProvider, isAdmin, useAuth } from "./auth/AuthProvider";
import { RedirectIfSignedIn, RequireAuth, RequireRole } from "./auth/guards";
import { useAction, useDashboard, useItem, useItems, useSpools } from "./hooks/queries";
import { AppError, borrow, cancelRequest, giveBack } from "./services";
import AppShell from "./components/AppShell";
import AdminLayout from "./components/AdminLayout";
import { QueryError } from "./components/QueryState";
import Home from "./pages/Home";
import Category from "./pages/Category";
import ItemDetail from "./pages/ItemDetail";
import Profile from "./pages/Profile";
import Notifications from "./pages/Notifications";
import ReportProblem from "./pages/ReportProblem";
import Filament from "./pages/Filament";
import SpoolDetail from "./pages/SpoolDetail";
import Availability from "./pages/admin/Availability";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminOrders from "./pages/admin/AdminOrders";
import AdminLoans from "./pages/admin/AdminLoans";
import AdminReports from "./pages/admin/AdminReports";
import AdminItems from "./pages/admin/AdminItems";
import ItemEditor from "./pages/admin/ItemEditor";
import StockCount from "./pages/admin/StockCount";
import AdminFilament from "./pages/admin/AdminFilament";
import AdminCategories from "./pages/admin/AdminCategories";
import AdminUsers from "./pages/admin/AdminUsers";
import AuditLog from "./pages/admin/AuditLog";
import SignIn from "./pages/auth/SignIn";
import SignUp from "./pages/auth/SignUp";
import { CheckEmail, ForgotPassword, ResetPassword } from "./pages/auth/RecoveryPages";
import { NotFound } from "./pages/Placeholder";
import type { BorrowRequest } from "./components/BorrowDialog";
import type { ReturnRequest } from "./components/ReturnDialog";

/* All page addresses live here.
   Data comes from Supabase through src/services, React Query caches it and refreshes it after every change.
   Sign-in pages are public, everything else needs a signed-in member, admin pages need a manager. */

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Sign in and account recovery */}
          <Route path="sign-in" element={<RedirectIfSignedIn><SignIn /></RedirectIfSignedIn>} />
          <Route path="sign-up" element={<RedirectIfSignedIn><SignUp /></RedirectIfSignedIn>} />
          <Route path="forgot-password" element={<RedirectIfSignedIn><ForgotPassword /></RedirectIfSignedIn>} />
          <Route path="check-email" element={<CheckEmail />} />
          <Route path="reset-password" element={<ResetPassword />} />

          <Route element={<RequireAuth><SignedInShell /></RequireAuth>}>
            {/* Member 1 — find and borrow */}
            <Route index element={<HomeRoute />} />
            <Route path="category/:name" element={<CategoryRoute />} />
            <Route path="items/:id" element={<ItemRoute />} />

            {/* Member pages */}
            <Route path="profile" element={<Profile />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="report" element={<ReportProblem />} />
            <Route path="filament" element={<Filament />} />
            <Route path="filament/:code" element={<SpoolDetail />} />

            {/* Admin (managers and admins only) */}
            <Route path="admin" element={<RequireRole min="manager"><AdminShell /></RequireRole>}>
              <Route index element={<AdminDashboard />} />
              <Route path="orders" element={<AdminOrders />} />
              <Route path="loans" element={<AdminLoans />} />
              <Route path="reports" element={<AdminReports />} />
              <Route path="availability" element={<AvailabilityRoute />} />
              <Route path="items" element={<AdminItems />} />
              <Route path="items/new" element={<ItemEditor />} />
              <Route path="items/:code" element={<ItemEditor />} />
              <Route path="stock-count" element={<StockCount />} />
              <Route path="filament" element={<AdminFilament />} />
              <Route path="categories" element={<AdminCategories />} />
              <Route path="users" element={<RequireRole min="admin"><AdminUsers /></RequireRole>} />
              <Route path="audit" element={<RequireRole min="admin"><AuditLog /></RequireRole>} />
            </Route>

            {/* Old addresses from the first prototype */}
            <Route path="orders" element={<Navigate to="/profile" replace />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

/* ---- Small route helpers: read the address, load the data, hand it to the page ---- */

function SignedInShell() {
  const { member } = useAuth();
  // RequireAuth only renders this once the member is loaded
  return member ? <AppShell member={member} /> : null;
}

function AdminShell() {
  const { member } = useAuth();
  const { data } = useDashboard(30);
  return <AdminLayout pendingCount={data?.pendingCount ?? 0} openReportCount={data?.openReportCount ?? 0} isAdmin={isAdmin(member)} />;
}

function PageError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return <main className="page"><QueryError error={error} onRetry={onRetry} /></main>;
}

function HomeRoute() {
  const { member } = useAuth();
  const items = useItems();
  const spools = useSpools();
  if (items.error) return <PageError error={items.error} onRetry={() => void items.refetch()} />;
  return <Home items={items.data ?? []} loading={items.isLoading} memberName={member?.name.split(" ")[0]}
    spoolCount={spools.data?.filter(s => s.status !== "empty").length} />;
}

function CategoryRoute() {
  const { name = "" } = useParams();
  const items = useItems();
  if (items.error) return <PageError error={items.error} onRetry={() => void items.refetch()} />;
  return <Category category={name} items={items.data ?? []} loading={items.isLoading} />;
}

function ItemRoute() {
  const { id = "" } = useParams();
  const details = useItem(id);
  const borrowIt = useAction((req: BorrowRequest) => borrow(details.data!.item, req));
  const returnIt = useAction((req: ReturnRequest) => giveBack(req));
  const cancelIt = useAction((borrowId: string) => cancelRequest(borrowId));

  if (details.isLoading) return <ItemSkeleton />;
  if (details.error) {
    if (details.error instanceof AppError && details.error.code === "not_found") return <NotFound />;
    return <PageError error={details.error} onRetry={() => void details.refetch()} />;
  }
  const { item, myLoan, myRequest, activeLoans } = details.data!;
  return (
    <ItemDetail
      item={item}
      activeLoans={activeLoans}
      myBorrow={myLoan ?? undefined}
      myRequest={myRequest ?? undefined}
      onBorrow={async req => { await borrowIt.mutateAsync(req); }}
      onReturn={async req => { await returnIt.mutateAsync(req); }}
      onCancelRequest={async id => { await cancelIt.mutateAsync(id); }}
    />
  );
}

function AvailabilityRoute() {
  const items = useItems();
  if (items.error) return <QueryError error={items.error} onRetry={() => void items.refetch()} />;
  return <Availability items={items.data ?? []} loading={items.isLoading} />;
}

function ItemSkeleton(): ReactNode {
  return (
    <main className="page" aria-busy="true">
      <div className="skeleton" style={{ height: 28, width: 120 }} />
      <section className="detail">
        <div className="skeleton" style={{ aspectRatio: "1", borderRadius: "var(--radius-lg)" }} />
        <div className="stack">
          <div className="skeleton" style={{ height: 24, width: 160 }} />
          <div className="skeleton" style={{ height: 40, width: "70%" }} />
          <div className="skeleton" style={{ height: 72 }} />
          <div className="skeleton" style={{ height: 72 }} />
        </div>
      </section>
    </main>
  );
}
