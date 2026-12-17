import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import { EmployerAuthGate } from "@/components/employer-dashboard/Layout/EmployerAuthGate";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import EmployerOnboarding from "@/pages/employer/dashboard/EmployerOnboarding";

/** Company creation has its own page, before entering the employer workspace. */
export default function CreateCompany() {
  const navigate = useNavigate();
  useDocumentTitle("Create a company page");

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="pt-16">
        <div className="mx-auto max-w-[1120px] px-4 pt-5 sm:px-8">
          <button
            type="button"
            onClick={() => {
              if (window.history.state?.idx > 0) navigate(-1);
              else navigate("/", { replace: true });
            }}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </button>
        </div>
        <EmployerAuthGate>
          <EmployerOnboarding choosePageType />
        </EmployerAuthGate>
      </main>
    </div>
  );
}
