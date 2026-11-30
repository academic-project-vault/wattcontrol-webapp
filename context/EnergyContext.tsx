"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  Bill,
  DEFAULT_BILLS,
  DEFAULT_ROOMS,
  DEFAULT_SETTINGS,
  Room,
  Settings,
  calculateExcess,
  calculateFine,
  calculateUsage,
  determineStatus,
  getCurrentPeriodName,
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
  updateSettings: (newSettings: Settings) => void;
  resetSimulation: () => void;
  addRoom: (room: Omit<Room, "id">) => void;
  updateRoom: (id: string, roomData: Partial<Room>) => void;
  deleteRoom: (id: string) => void;
  saveBatchReadings: (readings: { id: string; currentMeter: number }[]) => void;
  saveSingleReading: (id: string, currentMeter: number) => void;
  toggleBillPaid: (billId: string) => void;
}

const EnergyContext = createContext<EnergyContextType | undefined>(undefined);
const STORAGE_KEYS = {
  settings: "wattroom_settings_v1",
  rooms: "wattroom_rooms_v1",
  bills: "wattroom_bills_v1",
};

export function EnergyProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [rooms, setRoomsState] = useState<Room[]>([]);
  const [bills, setBillsState] = useState<Bill[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoaded, setIsLoaded] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedSettings = window.localStorage.getItem(STORAGE_KEYS.settings);
      const savedRooms = window.localStorage.getItem(STORAGE_KEYS.rooms);
      const savedBills = window.localStorage.getItem(STORAGE_KEYS.bills);

      setSettingsState(savedSettings ? JSON.parse(savedSettings) as Settings : DEFAULT_SETTINGS);
      setRoomsState(savedRooms ? JSON.parse(savedRooms) as Room[] : DEFAULT_ROOMS);
      setBillsState(savedBills ? JSON.parse(savedBills) as Bill[] : DEFAULT_BILLS);
      setIsLoaded(true);
    } catch (error) {
      setDataError(error instanceof Error ? `Gagal membaca data lokal: ${error.message}` : "Gagal membaca data lokal.");
    }
  }, []);

  const persistData = (nextSettings: Settings, nextRooms: Room[], nextBills: Bill[]) => {
    if (!isLoaded) return;

    try {
      window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(nextSettings));
      window.localStorage.setItem(STORAGE_KEYS.rooms, JSON.stringify(nextRooms));
      window.localStorage.setItem(STORAGE_KEYS.bills, JSON.stringify(nextBills));
      setDataError(null);
    } catch (error) {
      setDataError(error instanceof Error ? `Gagal menyimpan perubahan: ${error.message}` : "Gagal menyimpan perubahan.");
    }
  };

  const updateSettings = (newSettings: Settings) => {
    setSettingsState(newSettings);
    persistData(newSettings, rooms, bills);
  };

  const updateRooms = (newRooms: Room[]) => {
    setRoomsState(newRooms);
    persistData(settings, newRooms, bills);
  };

  const resetSimulation = () => {
    setSettingsState(DEFAULT_SETTINGS);
    setRoomsState(DEFAULT_ROOMS);
    setBillsState(DEFAULT_BILLS);
    persistData(DEFAULT_SETTINGS, DEFAULT_ROOMS, DEFAULT_BILLS);
  };

  const addRoom = (roomData: Omit<Room, "id">) => {
    const nextNum = rooms.length + 1;
    const newRoom: Room = {
      ...roomData,
      id: `rm-${String(nextNum).padStart(2, "0")}-${Date.now().toString().slice(-4)}`,
    };
    updateRooms([...rooms, newRoom]);
  };

  const updateRoom = (id: string, roomData: Partial<Room>) => {
    updateRooms(rooms.map((room) => room.id === id ? { ...room, ...roomData } : room));
  };

  const deleteRoom = (id: string) => {
    updateRooms(rooms.filter((room) => room.id !== id));
  };

  const saveBatchReadings = (readings: { id: string; currentMeter: number }[]) => {
    const period = getCurrentPeriodName();
    const readingMap = new Map(readings.map((reading) => [reading.id, reading.currentMeter]));
    const updatedRooms = rooms.map((room) => (
      readingMap.has(room.id)
        ? { ...room, currentMeter: readingMap.get(room.id)! }
        : room
    ));
    let updatedBills = [...bills];

    updatedRooms.forEach((room) => {
      if (room.status !== "Terisi") return;

      const used = calculateUsage(room.currentMeter, room.previousMeter);
      const status = determineStatus(used, settings.defaultQuota);

      if (status !== "OVER LIMIT") return;

      const excess = calculateExcess(used, settings.defaultQuota);
      const fine = calculateFine(excess, settings.tariffPerKwh);
      const existingIndex = updatedBills.findIndex(
        (bill) => bill.roomId === room.id && bill.period === period,
      );

      if (existingIndex >= 0) {
        updatedBills[existingIndex] = {
          ...updatedBills[existingIndex],
          usedKwh: used,
          excessKwh: excess,
          totalFine: fine,
          tenantName: room.tenantName,
          whatsapp: room.whatsapp,
        };
        return;
      }

      const newBill: Bill = {
        id: `bill-${Date.now()}-${room.id}`,
        period,
        roomId: room.id,
        roomNumber: room.roomNumber,
        tenantName: room.tenantName,
        whatsapp: room.whatsapp,
        usedKwh: used,
        excessKwh: excess,
        totalFine: fine,
        paid: false,
        createdAt: new Date().toISOString(),
      };
      updatedBills = [newBill, ...updatedBills];
    });

    setRoomsState(updatedRooms);
    setBillsState(updatedBills);
    persistData(settings, updatedRooms, updatedBills);
  };

  const saveSingleReading = (id: string, currentMeter: number) => {
    saveBatchReadings([{ id, currentMeter }]);
  };

  const toggleBillPaid = (billId: string) => {
    const updatedBills = bills.map((bill) => (
      bill.id === billId ? { ...bill, paid: !bill.paid } : bill
    ));
    setBillsState(updatedBills);
    persistData(settings, rooms, updatedBills);
  };

  const unpaidCount = bills.filter((bill) => !bill.paid).length;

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
        updateSettings,
        resetSimulation,
        addRoom,
        updateRoom,
        deleteRoom,
        saveBatchReadings,
        saveSingleReading,
        toggleBillPaid,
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
