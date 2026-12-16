// App.jsx
import { useToast } from "./hooks/useToast";
import Toast from "./components/Toast";
import Dashboard from "./components/dashboard/Dashboard";
import AuthGate from "./components/auth/AuthGate";

function App() {
  const { toast, showToast, hideToast } = useToast();

  return (
    <AuthGate>
      <div className="App">
        <Dashboard
          onError={(msg) => showToast(msg, "error")}
          onSuccess={(msg) => showToast(msg, "success")}
          showToast={showToast}
          toast={toast}
          hideToast={hideToast}
        />

        {toast && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={hideToast}
          />
        )}
      </div>
    </AuthGate>
  );
}

export default App;
