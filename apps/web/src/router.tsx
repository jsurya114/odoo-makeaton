// Defines the small set of shell routes while feature pages are added by their owners.
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from './components/common/AppShell';
import { LoginPage } from './features/auth/pages/LoginPage';
import { BookingBoardPage } from './features/bookings/pages/BookingBoardPage';
import { DashboardPage } from './features/dashboard/pages/DashboardPage';
import { FarmerNewPage } from './features/farmers/pages/FarmerNewPage';
import { FarmerProfilePage } from './features/farmers/pages/FarmerProfilePage';
import { FarmersPage } from './features/farmers/pages/FarmersPage';
import { JobPage } from './features/jobs/pages/JobPage';
import { JobsPage } from './features/jobs/pages/JobsPage';
import { ReviewJobPage } from './features/jobs/pages/ReviewJobPage';
import { ReviewListPage } from './features/jobs/pages/ReviewListPage';
import { OutboxPage } from './features/outbox/pages/OutboxPage';
import { RequestsPage } from './features/requests/pages/RequestsPage';
import { OverviewPage } from './features/home/pages/OverviewPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'bookings', element: <BookingBoardPage /> },
      { path: 'jobs', element: <JobsPage /> },
      { path: 'jobs/:bookingId', element: <JobPage /> },
      { path: 'review', element: <ReviewListPage /> },
      { path: 'review/:bookingId', element: <ReviewJobPage /> },
      { path: 'requests', element: <RequestsPage /> },
      { path: 'outbox', element: <OutboxPage /> },
      { path: 'farmers', element: <FarmersPage /> },
      { path: 'farmers/new', element: <FarmerNewPage /> },
      { path: 'farmers/:id', element: <FarmerProfilePage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
