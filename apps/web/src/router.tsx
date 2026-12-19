// Defines the small set of shell routes while feature pages are added by their owners.
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from './components/common/AppShell';
import { LoginPage } from './features/auth/pages/LoginPage';
import { BookingBoardPage } from './features/bookings/pages/BookingBoardPage';
import { OverviewPage } from './features/home/pages/OverviewPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'bookings', element: <BookingBoardPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
