import React from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Award,
  Building2,
  CheckCircle2,
  DoorOpen,
  FileSignature,
  Layers,
  MapPin,
  MinusCircle,
  PlusCircle,
  RotateCcw,
  UserCog,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  building: Building2,
  'arrow-up': ArrowUpCircle,
  'arrow-down': ArrowDownCircle,
  wallet: Wallet,
  user: UserCog,
  plus: PlusCircle,
  minus: MinusCircle,
  'map-pin': MapPin,
  check: CheckCircle2,
  file: FileSignature,
  layers: Layers,
  award: Award,
  door: DoorOpen,
  rotate: RotateCcw,
};

export const DECISION_ICON_OPTIONS = Object.keys(ICONS).map((k) => ({ value: k, label: k }));

export const DecisionIcon: React.FC<{ name?: string | null; className?: string }> = ({ name, className = 'h-5 w-5' }) => {
  const Icon = (name && ICONS[name]) || FileSignature;
  return <Icon className={className} aria-hidden />;
};
