import React from 'react';
import { Navigate } from 'react-router-dom';
import { getAccessToken } from '../lib/api';

const ProtectedRoute = ({ children, requireAdmin = false }) => {
  const token = getAccessToken();
  const username = localStorage.getItem('username');
  const role = (localStorage.getItem('role') || '').toLowerCase();

  if (!token || !username) {
    return <Navigate to="/" replace />;
  }

  if (requireAdmin && role !== 'admin' && username !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

export default ProtectedRoute;
