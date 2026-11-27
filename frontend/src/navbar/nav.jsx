import React, { useState, useEffect, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import IitiLogo from "../assets/navLogo/iitiLogo.png";
import { IoIosNotifications } from "react-icons/io";
import { FaBookBookmark, FaClipboardList } from "react-icons/fa6";

import Notifications from "../notifications/notifications";
import { authHeaders, clearSession } from "../auth/auth";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

function nav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [showNotification, setShowNotification] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);

  // Highlights the sidebar item that matches the current page
  const navItemClass = (active) =>
    `space-x-4 flex justify-center p-2 active:scale-95 cursor-pointer border-[0.5px] rounded-xl transition-all ${
      active
        ? "border-white/27 bg-[#067309] drop-shadow-lg/25"
        : "border-transparent hover:bg-white/10"
    }`;

  const checkUnread = useCallback(async () => {
    try {
      const [notifRes, evalRes] = await Promise.allSettled([
        fetch(`${API_BASE}/notifications`, { headers: { ...authHeaders() } }),
        fetch(`${API_BASE}/evaluation/notification`, { headers: { ...authHeaders() } }),
      ]);

      let unread = false;
      if (notifRes.status === "fulfilled" && notifRes.value.ok) {
        const data = await notifRes.value.json();
        unread = Array.isArray(data) && data.some((n) => n.unread);
      }
      if (!unread && evalRes.status === "fulfilled" && evalRes.value.ok) {
        const evalData = await evalRes.value.json();
        unread = Boolean(evalData?.should_notify);
      }

      setHasUnread(unread);
    } catch {
      // Silently ignore — the bell just won't show a dot if this fails
    }
  }, []);

  useEffect(() => {
    checkUnread();
  }, [checkUnread]);

  const handleCloseNotifications = () => {
    setShowNotification(false);
    checkUnread(); // re-check in case something was marked as read
  };

  const handleLogout = () => {
    clearSession();
    navigate("/login", { replace: true });
  };

  return (
    <>
      <aside className="font-RB text-white tracking-wide">
        <div
          className="bg-linear-to-b from-[#3B8126] to-[#175005]
                      fixed h-full w-[45%] md:w-87.5
                      p-6 drop-shadow-lg/50"
        >
          {/*IITI LOGO*/}
          <div className="flex justify-center m-6">
            <img
              src={IitiLogo}
              alt="IITI LOGO"
              className="w-39.25 h-39.25"
            />
          </div>

          {/*NAVIGATIONS*/}
          <div className="space-y-10 mt-20">
            {/*GRADE*/}
            <div
              onClick={() => navigate("/teacher")}
              className={navItemClass(pathname === "/teacher")}
            >
              <FaBookBookmark className="text-black bg-white p-0.5 w-6 h-6 rounded-md -ml-1" />
              <h1 className="font-medium mr-10">Grades</h1>
            </div>

            {/*EVALUATION*/}
            <div
              onClick={() => navigate("/teacher/evaluation")}
              className={navItemClass(pathname.startsWith("/teacher/evaluation"))}
            >
              <FaClipboardList className="text-black bg-white p-0.5 w-6 h-6 rounded-md -ml-1" />
              <h1 className="font-medium mr-6">Evaluation</h1>
            </div>
          </div>

          {/*LOG OUT*/}
          <div className="absolute bottom-6 left-6 right-6">
            <button
              onClick={handleLogout}
              className="w-full flex justify-center p-2 rounded-xl border border-white/30 hover:bg-white/10 active:scale-95 transition-all"
            >
              <span className="font-medium">Log out</span>
            </button>
          </div>
        </div>
      </aside>

      {/*NOTIFICATION ICON - floating, top-right of the page instead of the sidebar*/}
      <button
        onClick={() => setShowNotification(true)}
        className="fixed top-6 right-10 z-40 flex items-center justify-center
                   w-11 h-11 rounded-full bg-white border border-black/10
                   shadow-lg active:scale-95 hover:bg-gray-50 transition-all cursor-pointer"
        aria-label="Notifications"
      >
        <IoIosNotifications className="text-[#175005] w-6 h-6" />
        {hasUnread && (
          <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 border border-white" />
        )}
      </button>

      {showNotification && (
        <Notifications onClose={handleCloseNotifications} />
      )}
    </>
  );
}

export default nav;