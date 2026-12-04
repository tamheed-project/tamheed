import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router";
import { patientLink } from "./lib/patient-link";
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

function PatientRoute() {
  const { token = "" } = useParams();
  const target = patientLink(token);
  const redirect = new URL(target).origin !== window.location.origin;

  useEffect(() => {
    if (redirect) window.location.replace(target);
  }, [redirect, target]);

  return redirect ? null : <PatientFlow />;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/i/:token" element={<PatientRoute />} />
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
