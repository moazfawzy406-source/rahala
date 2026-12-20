import React from 'react';
import {
  Alarm,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowsClockwise,
  ArrowsIn,
  ArrowsOut,
  Bank,
  Bell,
  BellRinging,
  BookOpenText,
  CaretDown,
  CaretLeft,
  ChartBar,
  ChatCircleText,
  Check,
  CheckCircle,
  Checks,
  Clock,
  Columns,
  Compass,
  Copy,
  DotsThreeVertical,
  DownloadSimple,
  Eye,
  EyeSlash,
  Feather,
  FileText,
  FolderPlus,
  GearSix,
  HandWaving,
  Headphones,
  Image as ImageIcon,
  Info,
  LinkSimple,
  Lock,
  LockOpen,
  MagnifyingGlass,
  Microphone,
  MicrophoneSlash,
  Monitor,
  Palette,
  PaperPlaneTilt,
  Paperclip,
  Pause,
  PencilSimple,
  PhoneDisconnect,
  Play,
  Plus,
  PushPin,
  PushPinSlash,
  Scroll,
  Share,
  Shield,
  ShieldCheck,
  SignOut,
  SlidersHorizontal,
  Smiley,
  Sparkle,
  Square,
  SquaresFour,
  Stack,
  Star,
  TextT,
  Trash,
  Trophy,
  UploadSimple,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  UsersThree,
  VideoCamera,
  VideoCameraSlash,
  WarningCircle,
  SpeakerHigh,
  SpeakerSlash,
  X,
  ArrowSquareOut,
} from '@phosphor-icons/react';

type IconProps = { className?: string };

/**
 * RahhalaBrandLogo — Concept 03: Ra Monogram (مونوجرام «ر»)
 * Geometric swoosh inspired by Arabic «ر» paired with a 4-point guiding star.
 */
export function RahhalaBookMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M62 24C67.5 30 68.5 41 62 50C54.5 60.5 39 67.5 22 72"
        stroke="currentColor"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        d="M58 60C48 68 35 75 20 80"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.72"
      />
      <path
        d="M34 18L38.2 28.8L49 33L38.2 37.2L34 48L29.8 37.2L19 33L29.8 28.8L34 18Z"
        fill="currentColor"
      />
      <circle cx="66" cy="22" r="5" fill="currentColor" opacity="0.85" />
    </svg>
  );
}

export function SubjectIcon({ name, className = 'w-5 h-5' }: { name: string; className?: string }) {
  const props = { className, weight: 'duotone' as const, 'aria-hidden': true as const };
  switch (name) {
    case 'feather':
      return <Feather {...props} />;
    case 'scroll':
      return <Scroll {...props} />;
    case 'landmark':
      return <Bank {...props} />;
    case 'compass':
      return <Compass {...props} />;
    case 'layers':
      return <Stack {...props} />;
    default:
      return <BookOpenText {...props} />;
  }
}

export const Icons = {
  AlarmClock: (p: IconProps) => <Alarm weight="duotone" aria-hidden="true" {...p} />,
  ArrowDown: (p: IconProps) => <ArrowDown weight="bold" aria-hidden="true" {...p} />,
  ArrowRight: (p: IconProps) => <ArrowRight weight="bold" aria-hidden="true" {...p} />,
  ArrowUp: (p: IconProps) => <ArrowUp weight="bold" aria-hidden="true" {...p} />,
  BarChart: (p: IconProps) => <ChartBar weight="duotone" aria-hidden="true" {...p} />,
  Bell: (p: IconProps) => <Bell weight="duotone" aria-hidden="true" {...p} />,
  BellRing: (p: IconProps) => <BellRinging weight="duotone" aria-hidden="true" {...p} />,
  BookOpen: (p: IconProps) => <BookOpenText weight="duotone" aria-hidden="true" {...p} />,
  Check: (p: IconProps) => <Check weight="bold" aria-hidden="true" {...p} />,
  CheckCheck: (p: IconProps) => <Checks weight="bold" aria-hidden="true" {...p} />,
  CheckCircle: (p: IconProps) => <CheckCircle weight="duotone" aria-hidden="true" {...p} />,
  Clock: (p: IconProps) => <Clock weight="duotone" aria-hidden="true" {...p} />,
  ChevronDown: (p: IconProps) => <CaretDown weight="bold" aria-hidden="true" {...p} />,
  ChevronLeft: (p: IconProps) => <CaretLeft weight="bold" aria-hidden="true" {...p} />,
  Columns: (p: IconProps) => <Columns weight="duotone" aria-hidden="true" {...p} />,
  Copy: (p: IconProps) => <Copy weight="duotone" aria-hidden="true" {...p} />,
  Download: (p: IconProps) => <DownloadSimple weight="bold" aria-hidden="true" {...p} />,
  Edit: (p: IconProps) => <PencilSimple weight="duotone" aria-hidden="true" {...p} />,
  ExternalLink: (p: IconProps) => <ArrowSquareOut weight="bold" aria-hidden="true" {...p} />,
  Eye: (p: IconProps) => <Eye weight="duotone" aria-hidden="true" {...p} />,
  EyeOff: (p: IconProps) => <EyeSlash weight="duotone" aria-hidden="true" {...p} />,
  FileText: (p: IconProps) => <FileText weight="duotone" aria-hidden="true" {...p} />,
  FolderPlus: (p: IconProps) => <FolderPlus weight="duotone" aria-hidden="true" {...p} />,
  Hand: (p: IconProps) => <HandWaving weight="duotone" aria-hidden="true" {...p} />,
  Headphones: (p: IconProps) => <Headphones weight="duotone" aria-hidden="true" {...p} />,
  Image: (p: IconProps) => <ImageIcon weight="duotone" aria-hidden="true" {...p} />,
  Info: (p: IconProps) => <Info weight="duotone" aria-hidden="true" {...p} />,
  LayoutGrid: (p: IconProps) => <SquaresFour weight="duotone" aria-hidden="true" {...p} />,
  Link: (p: IconProps) => <LinkSimple weight="bold" aria-hidden="true" {...p} />,
  Lock: (p: IconProps) => <Lock weight="duotone" aria-hidden="true" {...p} />,
  LogOut: (p: IconProps) => <SignOut weight="bold" aria-hidden="true" {...p} />,
  Maximize: (p: IconProps) => <ArrowsOut weight="bold" aria-hidden="true" {...p} />,
  MessageSquare: (p: IconProps) => <ChatCircleText weight="duotone" aria-hidden="true" {...p} />,
  Mic: (p: IconProps) => <Microphone weight="duotone" aria-hidden="true" {...p} />,
  MicOff: (p: IconProps) => <MicrophoneSlash weight="duotone" aria-hidden="true" {...p} />,
  Minimize: (p: IconProps) => <ArrowsIn weight="bold" aria-hidden="true" {...p} />,
  Monitor: (p: IconProps) => <Monitor weight="duotone" aria-hidden="true" {...p} />,
  MoreVertical: (p: IconProps) => <DotsThreeVertical weight="bold" aria-hidden="true" {...p} />,
  Palette: (p: IconProps) => <Palette weight="duotone" aria-hidden="true" {...p} />,
  Paperclip: (p: IconProps) => <Paperclip weight="bold" aria-hidden="true" {...p} />,
  Pause: (p: IconProps) => <Pause weight="fill" aria-hidden="true" {...p} />,
  PhoneOff: (p: IconProps) => <PhoneDisconnect weight="duotone" aria-hidden="true" {...p} />,
  Pin: (p: IconProps) => <PushPin weight="duotone" aria-hidden="true" {...p} />,
  PinOff: (p: IconProps) => <PushPinSlash weight="duotone" aria-hidden="true" {...p} />,
  Play: (p: IconProps) => <Play weight="fill" aria-hidden="true" {...p} />,
  Plus: (p: IconProps) => <Plus weight="bold" aria-hidden="true" {...p} />,
  Refresh: (p: IconProps) => <ArrowsClockwise weight="bold" aria-hidden="true" {...p} />,
  Reply: (p: IconProps) => <Share weight="bold" aria-hidden="true" {...p} />,
  RotateCcw: (p: IconProps) => <ArrowCounterClockwise weight="bold" aria-hidden="true" {...p} />,
  Search: (p: IconProps) => <MagnifyingGlass weight="bold" aria-hidden="true" {...p} />,
  Send: (p: IconProps) => <PaperPlaneTilt weight="duotone" aria-hidden="true" {...p} />,
  Settings: (p: IconProps) => <GearSix weight="duotone" aria-hidden="true" {...p} />,
  Shield: (p: IconProps) => <Shield weight="duotone" aria-hidden="true" {...p} />,
  ShieldCheck: (p: IconProps) => <ShieldCheck weight="duotone" aria-hidden="true" {...p} />,
  Sliders: (p: IconProps) => <SlidersHorizontal weight="bold" aria-hidden="true" {...p} />,
  Smile: (p: IconProps) => <Smiley weight="duotone" aria-hidden="true" {...p} />,
  Sparkles: (p: IconProps) => <Sparkle weight="duotone" aria-hidden="true" {...p} />,
  Square: (p: IconProps) => <Square weight="fill" aria-hidden="true" {...p} />,
  Star: (p: IconProps) => <Star weight="duotone" aria-hidden="true" {...p} />,
  Trash: (p: IconProps) => <Trash weight="duotone" aria-hidden="true" {...p} />,
  Trophy: (p: IconProps) => <Trophy weight="duotone" aria-hidden="true" {...p} />,
  Type: (p: IconProps) => <TextT weight="bold" aria-hidden="true" {...p} />,
  Unlock: (p: IconProps) => <LockOpen weight="duotone" aria-hidden="true" {...p} />,
  Upload: (p: IconProps) => <UploadSimple weight="bold" aria-hidden="true" {...p} />,
  User: (p: IconProps) => <User weight="duotone" aria-hidden="true" {...p} />,
  UserCheck: (p: IconProps) => <UserCheck weight="duotone" aria-hidden="true" {...p} />,
  UserPlus: (p: IconProps) => <UserPlus weight="duotone" aria-hidden="true" {...p} />,
  Users: (p: IconProps) => <UsersThree weight="duotone" aria-hidden="true" {...p} />,
  UserX: (p: IconProps) => <UserMinus weight="duotone" aria-hidden="true" {...p} />,
  Video: (p: IconProps) => <VideoCamera weight="duotone" aria-hidden="true" {...p} />,
  VideoOff: (p: IconProps) => <VideoCameraSlash weight="duotone" aria-hidden="true" {...p} />,
  Volume2: (p: IconProps) => <SpeakerHigh weight="duotone" aria-hidden="true" {...p} />,
  VolumeX: (p: IconProps) => <SpeakerSlash weight="duotone" aria-hidden="true" {...p} />,
  AlertCircle: (p: IconProps) => <WarningCircle weight="duotone" aria-hidden="true" {...p} />,
  X: (p: IconProps) => <X weight="bold" aria-hidden="true" {...p} />,
};
