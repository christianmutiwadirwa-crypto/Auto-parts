import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ShopLayout } from './components/ShopLayout'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { LoginPage } from './features/auth/LoginPage'
import { PublicCatalogPage } from './features/catalog/PublicCatalogPage'
import { OwnerDashboardPage } from './features/dashboard/OwnerDashboardPage'
import { InventoryPage } from './features/inventory/InventoryPage'
import { CounterPosPage } from './features/pos/CounterPosPage'

function ProtectedRoute({
  children,
  ownerOnly = false,
}: {
  children: React.ReactNode
  ownerOnly?: boolean
}) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/staff" replace />
  if (ownerOnly && user.role !== 'owner') return <Navigate to="/pos" replace />
  return <ShopLayout>{children}</ShopLayout>
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<PublicCatalogPage />} />
            <Route path="/catalog" element={<PublicCatalogPage />} />
            <Route path="/staff" element={<LoginPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/pos"
              element={
                <ProtectedRoute>
                  <CounterPosPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/inventory"
              element={
                <ProtectedRoute ownerOnly>
                  <InventoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute ownerOnly>
                  <OwnerDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  )
}
