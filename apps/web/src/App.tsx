import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { ChangePassword } from "./pages/clinic/ChangePassword";
import { ClinicLayout } from "./pages/clinic/ClinicLayout";
import { Login } from "./pages/clinic/Login";
import { Settings } from "./pages/clinic/Settings";
import { EnginePreview } from "./pages/clinic/EnginePreview";
import { Setup } from "./pages/clinic/Setup";
import { SummaryPage } from "./pages/clinic/SummaryPage";
import { Today } from "./pages/clinic/Today";
import { PatientFlow } from "./pages/patient/PatientFlow";
import { Privacy } from "./pages/public/Privacy";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/i/:token" element={<PatientFlow />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/clinic/login" element={<Login />} />
        <Route path="/clinic/setup" element={<Setup />} />
        <Route path="/clinic" element={<ClinicLayout />}>
          <Route index element={<Today />} />
          <Route path="a/:id" element={<SummaryPage />} />
          <Route path="settings" element={<Settings />} />
          <Route path="engine-preview" element={<EnginePreview />} />
          <Route path="password" element={<ChangePassword />} />
        </Route>
        <Route path="*" element={<Navigate to="/clinic" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
