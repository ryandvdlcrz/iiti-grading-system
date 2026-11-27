import { useState, useEffect, useCallback } from "react";
import { MdWavingHand } from "react-icons/md";
import { authHeaders } from "../auth/auth";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

const EVALUATION_OPTIONS = [
  { key: "self", formType: "Self Evaluation", label: "Self Evaluation" },
  { key: "peer", formType: "Peer to Peer Evaluation", label: "Peer to Peer Evaluation" },
];

function Evaluation() {
  const [teacherName, setTeacherName] = useState("");
  const [status, setStatus] = useState(null);
  const [openingType, setOpeningType] = useState("");
  const [error, setError] = useState("");
  const [fallbackLink, setFallbackLink] = useState(null);

  const fetchStatus = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/evaluation/status`, {
        headers: { ...authHeaders() },
      });
      if (!response.ok) return;
      const data = await response.json();
      if (data.available) setStatus(data);
    } catch {
      // Status badges are optional — keep the buttons usable even if status fails
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function fetchMe() {
      try {
        const response = await fetch(`${API_BASE}/me`, { headers: { ...authHeaders() } });
        if (!response.ok) throw new Error("Failed to load teacher profile");
        const data = await response.json();
        if (active) setTeacherName(data.full_name);
      } catch {
        if (active) setTeacherName("Teacher");
      }
    }

    async function loadInitialStatus() {
      try {
        const response = await fetch(`${API_BASE}/evaluation/status`, {
          headers: { ...authHeaders() },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (active && data.available) setStatus(data);
      } catch {
        // Status badges are optional — keep the buttons usable even if status fails
      }
    }

    fetchMe();
    loadInitialStatus();

    const handleFocus = () => {
      void fetchStatus();
    };
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", handleFocus);
    };
  }, [fetchStatus]);

  const handleOpenEvaluation = async (formType) => {
    setError("");
    setFallbackLink(null);
    setOpeningType(formType);

    // Open synchronously on user click so popup blockers don't block the tab after fetch.
    const newTab = window.open("", "_blank");
    if (newTab) {
      newTab.opener = null;
    }

    try {
      const params = new URLSearchParams({ form_type: formType });
      const response = await fetch(`${API_BASE}/evaluation/my-link?${params.toString()}`, {
        headers: { ...authHeaders() },
      });
      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.url) {
        throw new Error(data?.detail || "Could not open the evaluation form.");
      }

      if (newTab && !newTab.closed) {
        newTab.location.href = data.url;
      } else {
        const opened = window.open(data.url, "_blank", "noopener,noreferrer");
        if (!opened) {
          setFallbackLink({ label: formType, url: data.url });
        }
      }
    } catch (err) {
      if (newTab && !newTab.closed) {
        newTab.close();
      }
      setError(err.message || "Could not connect to the evaluation server.");
    } finally {
      setOpeningType("");
    }
  };

  const renderBadge = (key) => {
    const info = status?.[key];
    if (!info) return null;

    if (info.done) {
      return (
        <span className="ml-2 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium">
          Completed
        </span>
      );
    }
    if (key === "peer" && info.submitted_count > 0) {
      return (
        <span className="ml-2 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium">
          {info.submitted_count}/{info.required} done
        </span>
      );
    }
    return null;
  };

  return (
    <div className="h-full pl-[55%] md:pl-88 font-RB">
      <div className="p-10">
        <div className="flex gap-2 font-medium text-2xl font-RB">
          <h1>Hello,</h1>
          <h1 className="text-[#DF9409]">{teacherName}</h1>
          <MdWavingHand className="text-[#DF9409]" />
        </div>

        <div className="mt-10">
          <div className="w-full min-h-[calc(100vh-14rem)] border rounded-2xl p-6 border-[#4E3404]/50 drop-shadow-lg/25 flex items-center justify-center">
            <div className="w-full max-w-md border border-black rounded-2xl px-10 py-12">
              <h1 className="text-center text-3xl font-medium">Evaluation</h1>

              <div className="mt-10 space-y-6">
                {EVALUATION_OPTIONS.map((option) => {
                  const isOpening = openingType === option.formType;
                  return (
                    <button
                      key={option.formType}
                      type="button"
                      disabled={Boolean(openingType)}
                      onClick={() => handleOpenEvaluation(option.formType)}
                      className="w-full h-12 rounded-lg bg-[#3B8126] text-white font-medium active:scale-95 hover:bg-[#2f6a1e] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center px-4"
                    >
                      <span>{isOpening ? "Opening..." : option.label}</span>
                      {!isOpening && renderBadge(option.key)}
                    </button>
                  );
                })}
              </div>

              {error && (
                <p className="mt-6 text-center text-sm text-red-600">{error}</p>
              )}

              {fallbackLink && (
                <p className="mt-6 text-center text-sm text-gray-700">
                  Popup blocked.{" "}
                  <a
                    href={fallbackLink.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#3B8126] underline"
                  >
                    Open {fallbackLink.label}
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Evaluation;
