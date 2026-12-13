import { Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { Contact } from "./pages/Contact";
import { Contacts } from "./pages/Contacts";
import { Dashboard } from "./pages/Dashboard";
import { Deal } from "./pages/Deal";
import { Deals } from "./pages/Deals";
import { Organization } from "./pages/Organization";
import { Organizations } from "./pages/Organizations";
import { Pipeline } from "./pages/Pipeline";

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/pipeline" element={<Pipeline />} />
        <Route path="/deals" element={<Deals />} />
        <Route path="/deals/:id" element={<Deal />} />
        <Route path="/contacts" element={<Contacts />} />
        <Route path="/contacts/:id" element={<Contact />} />
        <Route path="/organizations" element={<Organizations />} />
        <Route path="/organizations/:id" element={<Organization />} />
      </Route>
    </Routes>
  );
}
