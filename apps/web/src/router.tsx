// Defines the shell routes. Every screen sits behind RequireScreen, so a role only reaches screens it may use.
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from './components/common/AppShell';
import { RequireScreen } from './components/common/RequireScreen';
import { LoginPage } from './features/auth/pages/LoginPage';
import { KhataListPage } from './features/billing/pages/KhataListPage';
import { KhataPage } from './features/billing/pages/KhataPage';
import { BookingBoardPage } from './features/bookings/pages/BookingBoardPage';
import { DashboardPage } from './features/dashboard/pages/DashboardPage';
import { BookMachinePage } from './features/farmer-portal/pages/BookMachinePage';
import { FarmerSignUpPage } from './features/farmer-portal/pages/FarmerSignUpPage';
import { MyBookingPage } from './features/farmer-portal/pages/MyBookingPage';
import { MyBookingsPage } from './features/farmer-portal/pages/MyBookingsPage';
import { MyFieldsPage } from './features/farmer-portal/pages/MyFieldsPage';
import { SharedReportPage } from './features/dashboard/pages/SharedReportPage';
import { FarmerNewPage } from './features/farmers/pages/FarmerNewPage';
import { FarmerProfilePage } from './features/farmers/pages/FarmerProfilePage';
import { FarmersPage } from './features/farmers/pages/FarmersPage';
import { JobPage } from './features/jobs/pages/JobPage';
import { JobsPage } from './features/jobs/pages/JobsPage';
import { ReviewJobPage } from './features/jobs/pages/ReviewJobPage';
import { ReviewListPage } from './features/jobs/pages/ReviewListPage';
import { OutboxPage } from './features/outbox/pages/OutboxPage';
import { RequestsPage } from './features/requests/pages/RequestsPage';
import { MyPaymentsPage } from './features/payment-claims/pages/MyPaymentsPage';
import { PaymentClaimsPage } from './features/payment-claims/pages/PaymentClaimsPage';
import { OverviewPage } from './features/home/pages/OverviewPage';
import { MyEquipmentPage } from './features/partners/pages/MyEquipmentPage';
import { PartnersPage } from './features/partners/pages/PartnersPage';
import { ToolsPage } from './features/tools/pages/ToolsPage';
import { WalletPage } from './features/partners/pages/WalletPage';
import { SignupRequestsPage } from './features/signups/pages/SignupRequestsPage';
import { MachinesPage } from './features/machines/pages/MachinesPage';
import { ServiceDuePage } from './features/workshop/pages/ServiceDuePage';
import { SparePartsPage } from './features/workshop/pages/SparePartsPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/signup', element: <FarmerSignUpPage /> },
  // A share link opens without a sign-in, outside the shell.
  { path: '/share/:token', element: <SharedReportPage /> },
  {
    path: '/',
    element: <AppShell />,
    children: [
      // Each group opens only to the roles its API routes allow (SCREEN_ROLES in @dharti/shared).
      { element: <RequireScreen screen="home" />, children: [{ index: true, element: <OverviewPage /> }] },
      {
        element: <RequireScreen screen="dashboard" />,
        children: [{ path: 'dashboard', element: <DashboardPage /> }],
      },
      {
        element: <RequireScreen screen="bookings" />,
        children: [{ path: 'bookings', element: <BookingBoardPage /> }],
      },
      {
        element: <RequireScreen screen="jobs" />,
        children: [
          { path: 'jobs', element: <JobsPage /> },
          { path: 'jobs/:bookingId', element: <JobPage /> },
        ],
      },
      {
        element: <RequireScreen screen="requests" />,
        children: [{ path: 'requests', element: <RequestsPage /> }],
      },
      {
        element: <RequireScreen screen="review" />,
        children: [
          { path: 'review', element: <ReviewListPage /> },
          { path: 'review/:bookingId', element: <ReviewJobPage /> },
        ],
      },
      {
        element: <RequireScreen screen="billing" />,
        children: [
          { path: 'khata', element: <KhataListPage /> },
          { path: 'khata/:farmerId', element: <KhataPage /> },
        ],
      },
      { element: <RequireScreen screen="outbox" />, children: [{ path: 'outbox', element: <OutboxPage /> }] },
      {
        element: <RequireScreen screen="farmers" />,
        children: [
          { path: 'farmers', element: <FarmersPage /> },
          { path: 'farmers/new', element: <FarmerNewPage /> },
          { path: 'farmers/:id', element: <FarmerProfilePage /> },
        ],
      },
      {
        element: <RequireScreen screen="machines" />,
        children: [{ path: 'machines', element: <MachinesPage /> }],
      },
      {
        element: <RequireScreen screen="workshop" />,
        children: [
          { path: 'workshop', element: <ServiceDuePage /> },
          { path: 'workshop/parts', element: <SparePartsPage /> },
        ],
      },
      { element: <RequireScreen screen="tools" />, children: [{ path: 'tools', element: <ToolsPage /> }] },
      {
        element: <RequireScreen screen="myBookings" />,
        children: [
          { path: 'my', element: <MyBookingsPage /> },
          { path: 'my/book', element: <BookMachinePage /> },
          { path: 'my/bookings/:id', element: <MyBookingPage /> },
        ],
      },
      {
        element: <RequireScreen screen="myFields" />,
        children: [{ path: 'my/fields', element: <MyFieldsPage /> }],
      },
      {
        element: <RequireScreen screen="myPayments" />,
        children: [{ path: 'my/payments', element: <MyPaymentsPage /> }],
      },
      {
        element: <RequireScreen screen="payments" />,
        children: [{ path: 'payments', element: <PaymentClaimsPage /> }],
      },
      {
        element: <RequireScreen screen="signups" />,
        children: [{ path: 'signup-requests', element: <SignupRequestsPage /> }],
      },
      {
        element: <RequireScreen screen="partners" />,
        children: [{ path: 'partners', element: <PartnersPage /> }],
      },
      {
        element: <RequireScreen screen="equipment" />,
        children: [{ path: 'my-equipment', element: <MyEquipmentPage /> }],
      },
      { element: <RequireScreen screen="wallet" />, children: [{ path: 'wallet', element: <WalletPage /> }] },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
