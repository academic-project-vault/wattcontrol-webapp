"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  Bill,
  DEFAULT_SETTINGS,
  Room,
  Settings,
} from "@/lib/energyService";

interface EnergyContextType {
  settings: Settings;
  rooms: Room[];
  bills: Bill[];
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  unpaidCount: number;
  isLoaded: boolean;
  dataError: string | null;
  refreshEnergy: () => Promise<void>;
  clearEnergyState: () => void;
  updateSettings: (newSettings: Settings) => void;
  resetSimulation: () => void;
  addRoom: (room: Omit<Room, "id">) => void;
  updateRoom: (id: string, roomData: Partial<Room>) => void;
  deleteRoom: (id: string) => void;
  saveBatchReadings: (readings: { id: string; currentMeter: number }[]) => void;
  saveSingleReading: (id: string, currentMeter: number) => void;
  toggleBillPaid: (billId: string) => void;
  markBillWaSent: (billId: string) => void;
}

const EnergyContext = createContext<EnergyContextType | undefined>(undefined);

export function EnergyProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [rooms, setRoomsState] = useState<Room[]>([]);
  const [bills, setBillsState] = useState<Bill[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const clearEnergyState = useCallback(() => {
    setSettingsState(DEFAULT_SETTINGS);
    setRoomsState([]);
    setBillsState([]);
    setSearchQuery("");
    setDataError(null);
  }, []);

  const refreshEnergy = useCallback(async () => {
    try {
      const res = await fetch("/api/energy", { cache: "no-store" });
      if (res.status === 401) {
        clearEnergyState();
        setDataError("Sesi login tidak ditemukan atau telah berakhir. Silakan login kembali.");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.settings) setSettingsState(data.settings);
      setRoomsState(Array.isArray(data.rooms) ? data.rooms : []);
      setBillsState(Array.isArray(data.bills) ? data.bills : []);
      setDataError(null);
    } catch (e) {
      console.error("Failed to load WattRoom data from API:", e);
      setDataError("Gagal memuat data dari database.");
    } finally {
      setIsLoaded(true);
    }
  }, [clearEnergyState]);

  useEffect(() => {
    void refreshEnergy();
  }, [refreshEnergy]);

  const updateSettings = (newSettings: Settings) => {
    setSettingsState(newSettings);
    fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newSettings),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) setSettingsState(data.settings);
      })
      .catch((e) => console.error("Failed to update settings:", e));
  };

  const resetSimulation = () => {
    fetch("/api/settings/reset", { method: "POST" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) setSettingsState(data.settings);
        if (Array.isArray(data?.rooms)) setRoomsState(data.rooms);
        if (Array.isArray(data?.bills)) setBillsState(data.bills);
      })
      .catch((e) => console.error("Failed to reset simulation:", e));
  };

  const addRoom = (roomData: Omit<Room, "id">) => {
    fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(roomData),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.rooms)) setRoomsState(data.rooms);
      })
      .catch((e) => console.error("Failed to add room:", e));
  };

  const updateRoom = (id: string, roomData: Partial<Room>) => {
    setRoomsState((prev) => prev.map((r) => (r.id === id ? { ...r, ...roomData } : r)));
    fetch(`/api/rooms/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(roomData),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.rooms)) setRoomsState(data.rooms);
      })
      .catch((e) => console.error("Failed to update room:", e));
  };

  const deleteRoom = (id: string) => {
    setRoomsState((prev) => prev.filter((r) => r.id !== id));
    fetch(`/api/rooms/${encodeURIComponent(id)}`, { method: "DELETE" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.rooms)) setRoomsState(data.rooms);
        if (Array.isArray(data?.bills)) setBillsState(data.bills);
      })
      .catch((e) => console.error("Failed to delete room:", e));
  };

  const saveBatchReadings = (readings: { id: string; currentMeter: number }[]) => {
    fetch("/api/meter-readings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ readings }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.rooms)) setRoomsState(data.rooms);
        if (Array.isArray(data?.bills)) setBillsState(data.bills);
      })
      .catch((e) => console.error("Failed to save meter readings:", e));
  };

  const saveSingleReading = (id: string, currentMeter: number) => {
    saveBatchReadings([{ id, currentMeter }]);
  };

  const toggleBillPaid = (billId: string) => {
    const target = bills.find((b) => b.id === billId);
    if (!target) return;
    const nextPaid = !target.paid;
    setBillsState((prev) =>
      prev.map((b) => (b.id === billId ? { ...b, paid: nextPaid } : b))
    );
    fetch(`/api/bills/${encodeURIComponent(billId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paid: nextPaid }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.bills)) setBillsState(data.bills);
      })
      .catch((e) => console.error("Failed to toggle bill paid:", e));
  };

  const markBillWaSent = (billId: string) => {
    setBillsState((prev) =>
      prev.map((b) => (b.id === billId ? { ...b, isWaSent: true } : b))
    );
    fetch(`/api/bills/${encodeURIComponent(billId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isWaSent: true }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.bills)) setBillsState(data.bills);
      })
      .catch((e) => console.error("Failed to mark WA sent:", e));
  };

  const unpaidCount = bills.filter((b) => !b.paid).length;

  return (
    <EnergyContext.Provider
      value={{
        settings,
        rooms,
        bills,
        searchQuery,
        setSearchQuery,
        unpaidCount,
        isLoaded,
        dataError,
        refreshEnergy,
        clearEnergyState,
        updateSettings,
        resetSimulation,
        addRoom,
        updateRoom,
        deleteRoom,
        saveBatchReadings,
        saveSingleReading,
        toggleBillPaid,
        markBillWaSent,
      }}
    >
      {children}
    </EnergyContext.Provider>
  );
}

export function useEnergy() {
  const context = useContext(EnergyContext);
  if (!context) {
    throw new Error("useEnergy must be used within an EnergyProvider");
  }
  return context;
}
