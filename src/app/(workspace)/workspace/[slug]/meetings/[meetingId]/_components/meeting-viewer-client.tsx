"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { Play, Pause, ChevronLeft, Volume2, Volume1, VolumeX, Search, Edit2, Check, User, ListTodo, FileText, Loader2, RotateCcw, RotateCw, Compass, Mail, Copy, Share, Globe, Lock, Send, Bot, Highlighter, MessageSquare, Trash2, Sparkles, Scissors, Download, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { renameSpeakerAction, editSegmentAction, toggleActionItemAction, draftMeetingEmailAction, toggleMeetingPublicAction, askMeetingAIAction, clearMeetingChatAction, updateSegmentAnnotationAction, pingUserPresenceAction, syncMeetingDurationAction, retranscribeMeetingAction, generateSummaryAction, regenerateMeetingChaptersAction } from "../actions";
import { AudioSnippetClipperModal } from "@/components/meetings/audio-snippet-clipper";
import { MeetingExportModal } from "@/components/meetings/meeting-export-modal";
import { ModernWaveformVisualizer } from "@/components/meetings/modern-waveform-visualizer";
import { VolumeControl, VolumeControlHandle } from "@/components/meetings/volume-control";
import { formatSecondsToTime, formatDurationHuman } from "@/lib/time-utils";
import { INSIGHTS_PENDING_MESSAGE, INSIGHTS_TIMEOUT_MS } from "@/lib/insights-status";
import { saveOrUndo } from "@/lib/save-or-undo";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { useMediaSession } from "@/hooks/use-media-session";
import ReactMarkdown from "react-markdown";

interface Segment {
  id: string;
  speakerId: string;
  startTime: number;
  endTime: number;
  text: string;
  index: number;
  highlightColor?: string | null;
  noteText?: string | null;
  sentiment?: string | null;
  isEdited?: boolean | null;
}

function getOptimizedAudioUrl(url: string, shareToken?: string | null): string {
  if (!url) return "";

  if (url.includes("drive.google.com")) {
    let fileId = "";
    try {
      const urlObj = new URL(url);
      fileId = urlObj.searchParams.get("id") || "";
    } catch (e) {}

    if (!fileId) {
      const match = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (match) fileId = match[1];
    }

    if (fileId) {
      const tokenQuery = shareToken ? `&shareToken=${shareToken}` : "";
      return `/api/audio/gdrive?fileId=${fileId}${tokenQuery}`;
    }
  }

  return url;
}

interface SpeakerPalette {
  bg: string;
  text: string;
  border: string;
  rawHex: string;
}

const SPEAKER_PALETTES: SpeakerPalette[] = [
  { bg: "rgba(56, 189, 248, 0.16)", text: "#38bdf8", border: "rgba(56, 189, 248, 0.4)", rawHex: "#38bdf8" },
  { bg: "rgba(129, 140, 248, 0.16)", text: "#818cf8", border: "rgba(129, 140, 248, 0.4)", rawHex: "#818cf8" },
  { bg: "rgba(168, 85, 247, 0.16)", text: "#a855f7", border: "rgba(168, 85, 247, 0.4)", rawHex: "#a855f7" },
  { bg: "rgba(52, 211, 153, 0.16)", text: "#34d399", border: "rgba(52, 211, 153, 0.4)", rawHex: "#34d399" },
  { bg: "rgba(251, 191, 36, 0.16)", text: "#fbbf24", border: "rgba(251, 191, 36, 0.4)", rawHex: "#fbbf24" },
  { bg: "rgba(251, 113, 133, 0.16)", text: "#fb7185", border: "rgba(251, 113, 133, 0.4)", rawHex: "#fb7185" },
  { bg: "rgba(45, 212, 191, 0.16)", text: "#2dd4bf", border: "rgba(45, 212, 191, 0.4)", rawHex: "#2dd4bf" },
  { bg: "rgba(244, 114, 182, 0.16)", text: "#f472b6", border: "rgba(244, 114, 182, 0.4)", rawHex: "#f472b6" },
];

function getSpeakerColor(speakerId: string): SpeakerPalette {
  let hash = 0;
  for (let i = 0; i < speakerId.length; i++) {
    hash = speakerId.charCodeAt(i) + ((hash << 5) - hash);
  }
  const idx = Math.abs(hash) % SPEAKER_PALETTES.length;
  return SPEAKER_PALETTES[idx];
}

function getInitials(name: string): string {
  if (!name) return "SP";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

function highlightMatchedText(text: string, query: string) {
  if (!query || query.trim().length < 2) return text;
  const trimmed = query.trim();
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  if (parts.length <= 1) return text;
  return parts.map((part, index) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark key={index} className="bg-primary/25 text-primary font-semibold px-0.5 rounded">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function normalizeMarkdownText(rawText: string): string {
  if (!rawText) return "";
  let formatted = rawText;

  formatted = formatted.replace(/([^\n])\n(#{1,6}\s)/g, "$1\n\n$2");

  formatted = formatted.replace(/([^\n*-\d])\n([*\-+]\s|\d+\.\s)/g, "$1\n\n$2");

  formatted = formatted.replace(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g, (match, timeStr) => {
    const parts = timeStr.split(":").map(Number);
    let seconds = 0;
    if (parts.length === 3) {
      seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
      seconds = parts[0] * 60 + parts[1];
    }
    return `[${timeStr}](#seek-${seconds})`;
  });

  return formatted;
}

interface ActionItem {
  id: string;
  taskDescription: string;
  assigneeName: string | null;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
}

export interface ChatMessageItem {
  id?: string;
  sender: "user" | "ai";
  text: string;
  createdAt?: Date | string;
}

interface MeetingViewerClientProps {
  meeting: {
    id: string;
    title: string;
    description: string | null;
    audioUrl: string;
    durationSeconds: number;
    status: string;
    summaryMarkdown: string | null;
    chaptersJson?: string | null;
    isPublic?: boolean;
    shareToken?: string | null;
    createdAt?: Date | string;
  };
  segments: Segment[];
  speakerMap: Record<string, string>;
  actionItems: ActionItem[];
  workspaceSlug: string;
  isReadOnly?: boolean;
  initialChatMessages?: ChatMessageItem[];
  /** True while the server is still writing the summary, action items and chapters. */
  insightsPending?: boolean;
}

export function MeetingViewerClient({
  meeting,
  segments: initialSegments,
  speakerMap: initialSpeakerMap,
  actionItems: initialActionItems,
  workspaceSlug,
  isReadOnly = false,
  initialChatMessages = [],
  insightsPending = false,
}: MeetingViewerClientProps) {
  const router = useRouter();
  const [segments, setSegments] = useState<Segment[]>(initialSegments);
  const [speakerMap, setSpeakerMap] = useState<Record<string, string>>(initialSpeakerMap);
  const [actionItems, setActionItems] = useState<ActionItem[]>(initialActionItems);

  // Action items are edited locally, so only take the server's list when it was just written.
  const [wereInsightsPending, setWereInsightsPending] = useState(insightsPending);
  if (wereInsightsPending !== insightsPending) {
    setWereInsightsPending(insightsPending);
    setActionItems(initialActionItems);
  }

  // Load the summary and chapters as soon as the server has finished writing them.
  useEffect(() => {
    if (!insightsPending) return;
    const giveUpAt = Date.now() + INSIGHTS_TIMEOUT_MS;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/meetings/${meeting.id}/status`);
        const { progressMessage } = await res.json();
        const isDone = res.ok && progressMessage !== INSIGHTS_PENDING_MESSAGE;
        if (isDone || Date.now() > giveUpAt) router.refresh();
      } catch {
        // Offline or restarting: try again on the next tick.
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [insightsPending, meeting.id, router]);
  
  const [searchInputValue, setSearchInputValue] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    const trimmed = searchInputValue.trim();

    if (trimmed.length < 2) {
      setIsSearching(false);
      setDebouncedSearchQuery("");
      return;
    }

    setIsSearching(true);

    const timer = setTimeout(() => {
      React.startTransition(() => {
        setDebouncedSearchQuery(trimmed);
        setIsSearching(false);
      });
    }, 350);

    return () => clearTimeout(timer);
  }, [searchInputValue]);

  const [clipperState, setClipperState] = useState<{
    isOpen: boolean;
    startTime: number;
    endTime: number;
    text: string;
    speakerName: string;
  }>({
    isOpen: false,
    startTime: 0,
    endTime: 0,
    text: "",
    speakerName: "",
  });

  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const [localChaptersJson, setLocalChaptersJson] = useState<string | null>(meeting.chaptersJson || null);
  const [isRequestingChapters, setIsRegeneratingChapters] = useState(false);
  const isRegeneratingChapters = isRequestingChapters || insightsPending;

  useEffect(() => {
    setLocalChaptersJson(meeting.chaptersJson || null);
  }, [meeting.chaptersJson]);

  const chapters = useMemo(() => {
    if (!localChaptersJson) return [];
    try {
      return JSON.parse(localChaptersJson) as Array<{
        startTime: number;
        endTime: number;
        title: string;
        summary: string;
      }>;
    } catch (e) {
      console.error("Failed to parse chapters JSON", e);
      return [];
    }
  }, [localChaptersJson]);

  const handleRegenerateChapters = async () => {
    if (isRegeneratingChapters || isReadOnly) return;
    setIsRegeneratingChapters(true);
    try {
      const res = await regenerateMeetingChaptersAction(meeting.id, workspaceSlug);
      if (res.success && res.chapters) {
        setLocalChaptersJson(JSON.stringify(res.chapters));
      } else {
        alert(res.error || "Failed to regenerate chapters.");
      }
    } catch (err: any) {
      alert(err.message || "An error occurred while generating chapters.");
    } finally {
      setIsRegeneratingChapters(false);
    }
  };

  const [isDraftingEmail, setIsDraftingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");
  const [isCopying, setIsCopying] = useState(false);
  const [draftLoading, setDraftLoading] = useState(false);

  const [isPublic, setIsPublic] = useState(meeting.isPublic || false);
  const [shareToken, setShareToken] = useState(meeting.shareToken || null);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const welcomeMessage: ChatMessageItem = {
    sender: "ai",
    text: "Hello! I am MeetLog AI. Ask me any question about this meeting, and I will search the transcript for answers.",
  };

  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>(
    initialChatMessages && initialChatMessages.length > 0
      ? initialChatMessages
      : [welcomeMessage]
  );
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [isClearingChat, setIsClearingChat] = useState(false);
  const [copiedMsgIndex, setCopiedMsgIndex] = useState<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatLoading]);

  const handleClearChat = async () => {
    if (isClearingChat || isReadOnly) return;
    if (!window.confirm("Are you sure you want to clear the AI chat history for this meeting?")) return;
    setIsClearingChat(true);
    const previous = chatMessages;
    setChatMessages([welcomeMessage]);
    await saveOrUndo(
      () => clearMeetingChatAction(meeting.id, workspaceSlug),
      () => setChatMessages(previous)
    );
    setIsClearingChat(false);
  };

  const handleSendChatMessage = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const userText = (overrideText || chatInput).trim();
    if (!userText || chatLoading) return;

    setChatMessages((prev) => [...prev, { sender: "user", text: userText }]);
    setChatInput("");
    setChatLoading(true);

    try {
      const response = await askMeetingAIAction(
        meeting.id,
        userText,
        workspaceSlug
      );
      if (response.success && response.answer) {
        setChatMessages((prev) => [...prev, { sender: "ai", text: response.answer }]);
      } else {
        setChatMessages((prev) => [...prev, { sender: "ai", text: "I'm sorry, I encountered an issue retrieving the answer. Please try again." }]);
      }
    } catch (err) {
      console.error(err);
      setChatMessages((prev) => [...prev, { sender: "ai", text: "An error occurred while communicating with Gemini." }]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleToggleShare = async () => {
    const nextPublic = !isPublic;
    setIsPublic(nextPublic);
    try {
      const response = await toggleMeetingPublicAction(
        meeting.id,
        nextPublic,
        workspaceSlug
      );
      if (response.success) {
        setShareToken(response.shareToken);
      } else {
        setIsPublic(!nextPublic);
      }
    } catch (e) {
      console.error(e);
      setIsPublic(!nextPublic);
    }
  };

  const [activeUsers, setActiveUsers] = useState<Array<{ id: string; name: string; image: string | null; email: string }>>([]);
  const [mobileInsightsOpen, setMobileInsightsOpen] = useState(false);
  // Touch screens have no hover, so a tap shows the tools of one sentence.
  const [tappedSegmentId, setTappedSegmentId] = useState<string | null>(null);

  useEffect(() => {
    if (isReadOnly) return;

    const fetchPresence = async () => {
      try {
        const res = await pingUserPresenceAction(meeting.id, workspaceSlug);
        if (res.success && res.activeUsers) {
          setActiveUsers(res.activeUsers);
        }
      } catch (err) {
        console.error("Presence sync failed", err);
      }
    };

    fetchPresence();
    const interval = setInterval(fetchPresence, 30000);
    return () => clearInterval(interval);
  }, [meeting.id, workspaceSlug, isReadOnly]);

  const getShareLink = () => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/share/${shareToken}`;
  };

  const handleCopyShareLink = () => {
    const link = getShareLink();
    navigator.clipboard.writeText(link);
    setCopiedShareLink(true);
    setTimeout(() => setCopiedShareLink(false), 2000);
  };

  const handleDraftEmail = async () => {
    setDraftLoading(true);
    setIsDraftingEmail(true);
    setEmailDraft("");
    try {
      const response = await draftMeetingEmailAction(
        meeting.id,
        meeting.title,
        meeting.summaryMarkdown || "",
        workspaceSlug
      );
      if (response.success && response.emailDraft) {
        setEmailDraft(response.emailDraft);
      } else {
        setEmailDraft("Failed to generate email draft. Please verify your API keys.");
      }
    } catch (e) {
      console.error(e);
      setEmailDraft("An unexpected error occurred while generating the email draft.");
    } finally {
      setDraftLoading(false);
    }
  };

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(emailDraft);
    setIsCopying(true);
    setTimeout(() => setIsCopying(false), 2000);
  };

  const audioRef = useRef<HTMLVideoElement>(null);
  const volumeControlRef = useRef<VolumeControlHandle>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const youtubeVideoId = useMemo(() => {
    const url = meeting.audioUrl || "";
    if (url.includes("youtube.com") || url.includes("youtu.be")) {
      const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/);
      return match ? match[1] : null;
    }
    return null;
  }, [meeting.audioUrl]);

  const isVideoMedia = useMemo(() => {
    if (youtubeVideoId) return true;
    const combined = `${meeting.audioUrl || ""} ${meeting.title || ""}`.toLowerCase();
    return (
      combined.includes(".mp4") ||
      combined.includes(".webm") ||
      combined.includes(".mov") ||
      combined.includes(".mkv") ||
      combined.includes(".avi") ||
      combined.includes(".flv") ||
      combined.includes(".m4v") ||
      combined.includes("video")
    );
  }, [youtubeVideoId, meeting.audioUrl, meeting.title]);

  const [showVideo, setShowVideo] = useState(true);

  const sendYouTubeCommand = (func: string, args: any[] = []) => {
    const iframe = document.getElementById("yt-studio-player") as HTMLIFrameElement | null;
    if (iframe?.contentWindow) {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: "command", func, args }),
        "*"
      );
    }
  };

  useEffect(() => {
    if (!youtubeVideoId) return;

    const handleWindowMessage = (e: MessageEvent) => {
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (data && data.event === "infoDelivery" && data.info) {
          if (typeof data.info.currentTime === "number") {
            setCurrentTime(data.info.currentTime);
          }
          if (typeof data.info.playerState === "number") {
            if (data.info.playerState === 1) setIsPlaying(true);
            else if (data.info.playerState === 2 || data.info.playerState === 0) setIsPlaying(false);
          }
          if (typeof data.info.duration === "number" && data.info.duration > 0) {
            setAudioDuration(data.info.duration);
          }
        }
      } catch {}
    };

    window.addEventListener("message", handleWindowMessage);
    return () => window.removeEventListener("message", handleWindowMessage);
  }, [youtubeVideoId]);

  const maxSegmentDuration = useMemo(() => {
    return segments.reduce((max, s) => Math.max(max, s.endTime || 0), 0);
  }, [segments]);

  const initialDuration = useMemo(() => {
    if (meeting.durationSeconds && meeting.durationSeconds > 0) return meeting.durationSeconds;
    if (maxSegmentDuration > 0) return maxSegmentDuration;
    return 0;
  }, [maxSegmentDuration, meeting.durationSeconds]);

  const [audioDuration, setAudioDuration] = useState(initialDuration);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isRetranscribing, setIsRetranscribing] = useState(false);

  const togglePlaybackSpeed = () => {
    const speeds = [1, 1.25, 1.5, 2, 0.75];
    const nextIndex = (speeds.indexOf(playbackSpeed) + 1) % speeds.length;
    const nextSpeed = speeds[nextIndex];
    setPlaybackSpeed(nextSpeed);
    if (youtubeVideoId) {
      sendYouTubeCommand("setPlaybackRate", [nextSpeed]);
    } else if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const handleRetranscribe = async () => {
    if (isRetranscribing) return;
    const confirmed = window.confirm(
      "Are you sure you want to regenerate the transcript? This transcribes the recording again and replaces the current transcript, including your edits, highlights and notes."
    );
    if (!confirmed) return;

    setIsRetranscribing(true);
    try {
      const res = await retranscribeMeetingAction(meeting.id, workspaceSlug, "GEMINI");
      if (res.success) {
        window.location.reload();
      } else {
        alert(res.error || "Failed to start re-transcription.");
        setIsRetranscribing(false);
      }
    } catch (e: any) {
      alert(e.message || "Failed to start re-transcription.");
      setIsRetranscribing(false);
    }
  };

  const [isRequestingSummary, setIsGeneratingSummary] = useState(false);
  const isGeneratingSummary = isRequestingSummary || insightsPending;

  const handleGenerateSummary = async () => {
    if (isGeneratingSummary) return;
    setIsGeneratingSummary(true);
    try {
      const res = await generateSummaryAction(meeting.id, workspaceSlug);
      if (res.success) {
        window.location.reload();
      } else {
        alert(res.error || "Failed to generate summary. Please verify active Gemini API keys.");
        setIsGeneratingSummary(false);
      }
    } catch (e: any) {
      alert(e.message || "Failed to generate summary.");
      setIsGeneratingSummary(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const timeParam = params.get("t");
    if (timeParam) {
      const seconds = parseFloat(timeParam);
      if (!isNaN(seconds)) {
        const timer = setTimeout(() => {
          seekTo(seconds);
        }, 500);
        return () => clearTimeout(timer);
      }
    }
  }, []);

  const [editingSpeakerId, setEditingSpeakerId] = useState<string | null>(null);
  const [editingSpeakerName, setEditingSpeakerName] = useState("");

  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [editingSegmentText, setEditingSegmentText] = useState("");

  const originalTextMap = useRef<Record<string, string>>(
    initialSegments.reduce((acc, seg) => {
      acc[seg.id] = seg.text.trim();
      return acc;
    }, {} as Record<string, string>)
  );

  const [editingNoteSegmentId, setEditingNoteSegmentId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");

  const tabsListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = tabsListRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  const handleSaveHighlight = async (segmentId: string, color: string | null) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === segmentId ? { ...seg, highlightColor: color } : seg))
    );
    const segment = segments.find(s => s.id === segmentId);
    const currentNote = segment?.noteText || null;
    await saveOrUndo(
      () => updateSegmentAnnotationAction(segmentId, meeting.id, color, currentNote, workspaceSlug),
      () => setSegments(segments)
    );
  };

  const handleSaveNote = async (segmentId: string) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === segmentId ? { ...seg, noteText: editingNoteText.trim() || null } : seg))
    );
    const segment = segments.find(s => s.id === segmentId);
    const currentHighlight = segment?.highlightColor || null;
    setEditingNoteSegmentId(null);
    await saveOrUndo(
      () =>
        updateSegmentAnnotationAction(
          segmentId,
          meeting.id,
          currentHighlight,
          editingNoteText.trim() || null,
          workspaceSlug
        ),
      () => setSegments(segments)
    );
  };

  const handleDeleteNote = async (segmentId: string) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === segmentId ? { ...seg, noteText: null } : seg))
    );
    const segment = segments.find(s => s.id === segmentId);
    const currentHighlight = segment?.highlightColor || null;
    await saveOrUndo(
      () => updateSegmentAnnotationAction(segmentId, meeting.id, currentHighlight, null, workspaceSlug),
      () => setSegments(segments)
    );
  };

  const transcriptContainerRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  const activeSegmentIndex = useMemo(() => {
    if (!segments || segments.length === 0) return -1;
    // 1. Exact match within segment bounds
    const exact = segments.findIndex(
      (seg) => currentTime >= seg.startTime && currentTime <= seg.endTime
    );
    if (exact !== -1) return exact;

    // 2. Continuous speech tolerance (tracks active speaker across brief pauses)
    return segments.findIndex((seg, idx) => {
      const nextSeg = segments[idx + 1];
      const nextStart = nextSeg ? nextSeg.startTime : seg.endTime + 1.5;
      return currentTime >= seg.startTime - 0.15 && currentTime < nextStart;
    });
  }, [segments, currentTime]);

  const [selectedSpeakers, setSelectedSpeakers] = useState<string[]>([]);

  const allSpeakers = useMemo(() => {
    const uniqueIds = Array.from(new Set(segments.map(s => s.speakerId)));
    return uniqueIds.map(id => ({
      id,
      name: speakerMap[id] || id,
      colors: getSpeakerColor(id)
    }));
  }, [segments, speakerMap]);

  const waveformBars = useMemo(() => {
    const numBars = 120;
    const effectiveDuration = audioDuration || maxSegmentDuration || meeting.durationSeconds || 1;
    const interval = effectiveDuration / numBars;

    const bars = [];
    for (let i = 0; i < numBars; i++) {
      const barStart = i * interval;
      const barEnd = barStart + interval;

      const overlappingSeg = segments.find(
        (seg) =>
          (seg.startTime >= barStart && seg.startTime < barEnd) ||
          (seg.endTime > barStart && seg.endTime <= barEnd) ||
          (seg.startTime <= barStart && seg.endTime >= barEnd)
      );

      if (overlappingSeg) {
        const charSum = overlappingSeg.speakerId.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
        const pseudoWave = Math.sin(i * 0.45) * 16 + Math.cos(i * 0.8) * 10;
        const baseHeight = 46 + ((charSum * 11 + i * 17) % 36);
        const clampedHeight = Math.max(30, Math.min(100, Math.round(baseHeight + pseudoWave)));
        bars.push({ height: clampedHeight, isSilent: false });
      } else {
        const ambientHeight = 20 + ((i * 7) % 6);
        bars.push({ height: ambientHeight, isSilent: true });
      }
    }
    return bars;
  }, [segments, audioDuration, maxSegmentDuration, meeting.durationSeconds]);

  const filteredSegments = useMemo(() => {
    const seen = new Set<string>();
    const query = debouncedSearchQuery.toLowerCase().trim();

    return segments.filter((seg) => {
      const key = `${seg.speakerId}_${Math.floor(seg.startTime)}_${seg.text.trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);

      const matchesSearch = query.length >= 2
        ? seg.text.toLowerCase().includes(query) ||
          (speakerMap[seg.speakerId] || seg.speakerId)
            .toLowerCase()
            .includes(query)
        : true;
      
      const matchesSpeaker = selectedSpeakers.length === 0 || selectedSpeakers.includes(seg.speakerId);
      
      return matchesSearch && matchesSpeaker;
    });
  }, [segments, debouncedSearchQuery, speakerMap, selectedSpeakers]);

  const togglePlay = () => {
    if (youtubeVideoId) {
      if (isPlaying) {
        sendYouTubeCommand("pauseVideo");
        setIsPlaying(false);
      } else {
        sendYouTubeCommand("playVideo");
        setIsPlaying(true);
      }
      return;
    }
    if (!audioRef.current) return;
    if (audioRef.current.paused) {
      audioRef.current.play().catch(console.error);
    } else {
      audioRef.current.pause();
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      const browserDuration = audioRef.current.duration;
      if (browserDuration && !isNaN(browserDuration) && browserDuration !== Infinity && browserDuration > 0) {
        setAudioDuration(browserDuration);
        if (Math.abs((meeting.durationSeconds || 0) - browserDuration) > 15 && !isReadOnly) {
          syncMeetingDurationAction(meeting.id, browserDuration, workspaceSlug).catch(console.error);
        }
      } else if (maxSegmentDuration > 0) {
        setAudioDuration(maxSegmentDuration);
      } else if (meeting.durationSeconds && meeting.durationSeconds > 0) {
        setAudioDuration(meeting.durationSeconds);
      }
    }
  };

  const seekTo = (seconds: number) => {
    setCurrentTime(seconds);
    if (youtubeVideoId) {
      sendYouTubeCommand("seekTo", [seconds, true]);
      return;
    }
    if (audioRef.current) {
      audioRef.current.currentTime = seconds;
    }
  };

  const seekToAndPlay = (seconds: number) => {
    setCurrentTime(seconds);
    if (youtubeVideoId) {
      sendYouTubeCommand("seekTo", [seconds, true]);
      sendYouTubeCommand("playVideo");
      setIsPlaying(true);
      return;
    }
    if (audioRef.current) {
      audioRef.current.currentTime = seconds;
      if (audioRef.current.paused) {
        audioRef.current.play().catch(console.error);
      }
    }
  };

  const skipBackward = () => {
    const target = Math.max(0, currentTime - 10);
    seekTo(target);
  };

  const skipForward = () => {
    const target = Math.min(audioDuration, currentTime + 10);
    seekTo(target);
  };

  useMediaSession({
    title: meeting.title,
    isPlaying,
    onTogglePlay: togglePlay,
    onSkipBackward: skipBackward,
    onSkipForward: skipForward,
  });

  const handleTimelineChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    seekTo(time);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === "INPUT" ||
         activeEl.tagName === "TEXTAREA" ||
         activeEl.getAttribute("contenteditable") === "true")
      ) {
        return;
      }

      switch (e.code) {
        case "Space":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowLeft":
          e.preventDefault();
          skipBackward();
          break;
        case "ArrowRight":
          e.preventDefault();
          skipForward();
          break;
        case "ArrowUp":
          e.preventDefault();
          if (audioRef.current) {
            const next = Math.min(1, audioRef.current.volume + 0.05);
            volumeControlRef.current?.setVolumeLevel(next);
          }
          break;
        case "ArrowDown":
          e.preventDefault();
          if (audioRef.current) {
            const next = Math.max(0, audioRef.current.volume - 0.05);
            volumeControlRef.current?.setVolumeLevel(next);
          }
          break;
        case "KeyM":
          e.preventDefault();
          volumeControlRef.current?.toggleMute();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [audioDuration]);

  useEffect(() => {
    if (!autoScroll || activeSegmentIndex === -1) return;

    const activeSeg = segments[activeSegmentIndex];
    if (!activeSeg) return;

    const element = document.getElementById(`segment-${activeSeg.id}`);
    const container = transcriptContainerRef.current;

    if (element && container) {
      const containerTop = container.getBoundingClientRect().top;
      const elementTop = element.getBoundingClientRect().top;
      const relativeTop = elementTop - containerTop + container.scrollTop;

      container.scrollTo({
        top: relativeTop - 12,
        behavior: "smooth",
      });
    }
  }, [activeSegmentIndex, autoScroll, segments]);

  const handleRenameSpeaker = async (speakerId: string) => {
    if (!editingSpeakerName.trim()) return;
    
    setSpeakerMap((prev) => ({ ...prev, [speakerId]: editingSpeakerName.trim() }));
    setEditingSpeakerId(null);

    await saveOrUndo(
      () => renameSpeakerAction(meeting.id, speakerId, editingSpeakerName.trim(), workspaceSlug),
      () => setSpeakerMap(speakerMap)
    );
  };

  const handleEditSegment = async (segmentId: string) => {
    const trimmedNewText = editingSegmentText.trim();
    if (!trimmedNewText) return;

    const originalText = originalTextMap.current[segmentId] || "";
    const willBeEdited = trimmedNewText !== originalText;

    setSegments((prev) =>
      prev.map((seg) =>
        seg.id === segmentId
          ? { ...seg, text: trimmedNewText, isEdited: willBeEdited }
          : seg
      )
    );
    setEditingSegmentId(null);

    await saveOrUndo(
      () => editSegmentAction(segmentId, trimmedNewText, meeting.id, workspaceSlug, willBeEdited),
      () => setSegments(segments)
    );
  };

  const handleToggleActionItem = async (itemId: string, currentStatus: "PENDING" | "IN_PROGRESS" | "COMPLETED") => {
    const nextStatus = currentStatus === "PENDING" ? "COMPLETED" : "PENDING";
    
    setActionItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, status: nextStatus } : item))
    );

    await saveOrUndo(
      () => toggleActionItemAction(itemId, nextStatus === "COMPLETED", meeting.id, workspaceSlug),
      () => setActionItems(actionItems)
    );
  };

  const formatTime = (secs: number) => {
    const isLong = (audioDuration || meeting.durationSeconds || 0) >= 3600;
    return formatSecondsToTime(secs, isLong);
  };

  const renderInsightsDashboard = () => {
    return (
      <Tabs defaultValue="summary" className="flex-1 flex flex-col overflow-hidden">
        <div className="px-2.5 py-2 border-b border-border bg-muted/30 shrink-0">
          <TabsList
            ref={tabsListRef}
            className="flex w-full h-9 bg-muted/20 p-1 overflow-x-auto overflow-y-hidden scrollbar-none [&&::-webkit-scrollbar]:hidden gap-0.5 shrink-0 rounded-lg"
          >
            <TabsTrigger value="summary" className="text-[10px] sm:text-[11px] lg:text-xs font-semibold flex items-center justify-center gap-1 h-7 px-1 sm:px-1.5 flex-1 shrink-0 select-none whitespace-nowrap">
              <FileText className="size-3.5" /> Summary
            </TabsTrigger>
            <TabsTrigger value="chapters" className="text-[10px] sm:text-[11px] lg:text-xs font-semibold flex items-center justify-center gap-1 h-7 px-1 sm:px-1.5 flex-1 shrink-0 select-none whitespace-nowrap">
              <Compass className="size-3.5" /> Chapters
            </TabsTrigger>
            {/* Asking the AI uses the workspace's quota, so it is for members only. */}
            {!isReadOnly && (
              <TabsTrigger value="ask-ai" className="text-[10px] sm:text-[11px] lg:text-xs font-semibold flex items-center justify-center gap-1 h-7 px-1 sm:px-1.5 flex-1 shrink-0 select-none whitespace-nowrap">
                <Bot className="size-3.5" /> Ask AI
              </TabsTrigger>
            )}
            <TabsTrigger value="actions" className="text-[10px] sm:text-[11px] lg:text-xs font-semibold flex items-center justify-center gap-1 h-7 px-1 sm:px-1.5 flex-1 shrink-0 select-none whitespace-nowrap">
              <ListTodo className="size-3.5" /> Actions
            </TabsTrigger>
          </TabsList>
        </div>

        {}
        <TabsContent value="chapters" className="flex-1 overflow-y-auto p-4 sm:p-5 focus-visible:ring-0 m-0">
          <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Compass className="size-4 text-primary" /> Meeting Chapters
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {chapters.length > 0
                  ? `${chapters.length} chapters covering full meeting (${formatDurationHuman(audioDuration || meeting.durationSeconds || 0)})`
                  : "Topic navigation & breakdown across recording"}
              </p>
            </div>
            {!isReadOnly && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleRegenerateChapters}
                disabled={isRegeneratingChapters}
                className="h-8 px-2.5 sm:px-3 text-xs font-semibold gap-1.5 rounded-lg border-border hover:bg-muted cursor-pointer transition-all shadow-xs shrink-0"
                title="Re-analyze meeting audio with Gemini AI to generate complete chapters covering the whole recording"
              >
                {isRegeneratingChapters ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="size-3.5 text-primary" />
                    <span>Re-analyze</span>
                  </>
                )}
              </Button>
            )}
          </div>
          
          {chapters.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 text-center border border-dashed border-border rounded-xl bg-card/40 my-2">
              <div className="size-12 rounded-full bg-primary/10 flex items-center justify-center mb-3">
                <Compass className="size-6 text-primary" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                No chapters generated yet
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-xs leading-relaxed">
                Generate AI chapters to navigate topic switches and jump directly to key discussions across the full timeline.
              </p>
              {!isReadOnly && (
                <Button
                  onClick={handleRegenerateChapters}
                  disabled={isRegeneratingChapters}
                  size="sm"
                  className="mt-4 gap-1.5 text-xs font-semibold cursor-pointer shadow-xs"
                >
                  {isRegeneratingChapters ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Analyzing Timeline...
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-3.5" />
                      Analyze Chapters Now
                    </>
                  )}
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {chapters.map((chapter, idx) => {
                const isActive = currentTime >= chapter.startTime && currentTime <= chapter.endTime;
                const chapterDuration = Math.max(0, chapter.endTime - chapter.startTime);
                return (
                  <div
                    key={idx}
                    onClick={() => seekToAndPlay(chapter.startTime)}
                    className={`group relative flex flex-col gap-1.5 rounded-xl border p-3.5 shadow-xs hover:border-primary/60 transition-all cursor-pointer select-none ${
                      isActive
                        ? "border-primary bg-primary/5 ring-1 ring-primary shadow-sm"
                        : "border-border bg-card hover:bg-muted/15"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                            isActive
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors truncate">
                          {chapter.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isActive && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary/15 text-primary border border-primary/30 tracking-wider uppercase">
                            <span className="size-1.5 rounded-full bg-primary animate-ping" />
                            Playing
                          </span>
                        )}
                        <span className="text-xs font-mono font-bold bg-muted text-muted-foreground px-2 py-0.5 rounded-md border border-border/50">
                          {formatTime(chapter.startTime)} - {formatTime(chapter.endTime)}
                        </span>
                        {chapterDuration > 0 && (
                          <span className="text-[11px] font-mono text-muted-foreground/80 hidden sm:inline">
                            ({formatDurationHuman(chapterDuration)})
                          </span>
                        )}
                      </div>
                    </div>
                    {chapter.summary && (
                      <p className="text-xs text-muted-foreground leading-relaxed pl-8">
                        {chapter.summary}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {}
        {/* ASK AI TAB */}
        <TabsContent value="ask-ai" className="flex-1 flex flex-col overflow-hidden m-0 focus-visible:ring-0">
          {/* Chat Header Bar */}
          <div className="px-3.5 py-2 border-b border-border/60 bg-card/50 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex size-2 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/70 opacity-75" />
                <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
              </div>
              <span className="text-xs font-semibold text-foreground tracking-tight">AI Meeting Copilot</span>
              <span className="inline-flex items-center rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground leading-none tracking-wide select-none">
                Gemini
              </span>
            </div>
            {chatMessages.length > 1 && !isReadOnly && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearChat}
                disabled={isClearingChat || chatLoading}
                className="h-6 px-2 text-[11px] font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer transition-colors gap-1"
                title="Clear conversation history"
              >
                {isClearingChat ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
                Clear History
              </Button>
            )}
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted/5 scrollbar-thin">
            {chatMessages.map((msg, index) => {
              const isUser = msg.sender === "user";
              return (
                <div
                  key={index}
                  className={`flex items-start gap-2.5 max-w-[90%] ${
                    isUser ? "ml-auto flex-row-reverse" : "mr-auto"
                  }`}
                >
                  {/* Avatar */}
                  <div
                    className={`size-7 rounded-lg flex items-center justify-center shrink-0 border text-xs font-semibold ${
                      isUser
                        ? "bg-muted text-muted-foreground border-border/80"
                        : "bg-primary/10 text-primary border-primary/20"
                    }`}
                  >
                    {isUser ? <User className="size-3.5" /> : <Bot className="size-3.5" />}
                  </div>

                  {/* Message Bubble */}
                  {isUser ? (
                    <div className="rounded-2xl rounded-tr-none px-3.5 py-2.5 bg-primary text-primary-foreground border border-primary/20 text-[13.5px] leading-relaxed shadow-xs select-text">
                      {msg.text}
                    </div>
                  ) : (
                    <div className="rounded-2xl rounded-tl-none p-3.5 border bg-card text-foreground border-border shadow-xs select-text space-y-2 max-w-full">
                      <div className="text-[13.5px] leading-relaxed">
                        <ReactMarkdown
                          components={{
                            h1: ({ node, ...props }) => (
                              <h1 className="text-base font-bold text-foreground mt-3 mb-1.5 pb-1 border-b border-border/50" {...props} />
                            ),
                            h2: ({ node, ...props }) => (
                              <h2 className="text-sm font-bold text-foreground mt-3 mb-1 pb-0.5 border-b border-border/30" {...props} />
                            ),
                            h3: ({ node, ...props }) => (
                              <h3 className="text-sm font-semibold text-primary mt-2.5 mb-1" {...props} />
                            ),
                            h4: ({ node, ...props }) => (
                              <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider mt-2 mb-0.5" {...props} />
                            ),
                            p: ({ node, ...props }) => (
                              <p className="mb-2 last:mb-0 text-foreground/90 leading-relaxed text-[13.5px]" {...props} />
                            ),
                            ul: ({ node, ...props }) => (
                              <ul className="list-disc pl-5 my-2 space-y-1.5 text-[13.5px] text-foreground/90" {...props} />
                            ),
                            ol: ({ node, ...props }) => (
                              <ol className="list-decimal pl-5 my-2 space-y-1.5 text-[13.5px] text-foreground/90" {...props} />
                            ),
                            li: ({ node, ...props }) => (
                              <li className="leading-relaxed pl-0.5" {...props} />
                            ),
                            strong: ({ node, ...props }) => (
                              <strong className="font-semibold text-foreground" {...props} />
                            ),
                            em: ({ node, ...props }) => (
                              <em className="italic text-foreground/85" {...props} />
                            ),
                            code: ({ node, className, children, ...props }) => (
                              <code className="bg-muted px-1.5 py-0.5 rounded text-xs font-mono border border-border/60 text-primary" {...props}>
                                {children}
                              </code>
                            ),
                            pre: ({ node, children, ...props }) => (
                              <pre className="bg-muted/70 p-3 rounded-lg border border-border/60 overflow-x-auto text-xs font-mono my-2 text-foreground/90" {...props}>
                                {children}
                              </pre>
                            ),
                            blockquote: ({ node, ...props }) => (
                              <blockquote className="border-l-2 border-primary/60 pl-3 italic my-2 text-muted-foreground text-xs" {...props} />
                            ),
                            hr: () => <hr className="my-2.5 border-border/50" />,
                            a: ({ href, children, ...props }) => {
                              if (href?.startsWith("#seek-")) {
                                const seconds = Number(href.replace("#seek-", ""));
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      seekToAndPlay(seconds);
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-primary/10 hover:bg-primary text-primary hover:text-primary-foreground font-mono text-xs font-semibold border border-primary/20 transition-all cursor-pointer select-none"
                                    title={`Jump audio to ${children}`}
                                  >
                                    <Play className="size-2.5 fill-current" />
                                    <span>{children}</span>
                                  </button>
                                );
                              }
                              return (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-primary underline underline-offset-2 hover:text-primary/80"
                                  {...props}
                                >
                                  {children}
                                </a>
                              );
                            },
                          }}
                        >
                          {normalizeMarkdownText(msg.text)}
                        </ReactMarkdown>
                      </div>

                      {/* Copy button on AI responses */}
                      {index > 0 && (
                        <div className="flex items-center justify-end pt-1 mt-1 border-t border-border/30">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(msg.text);
                              setCopiedMsgIndex(index);
                              setTimeout(() => setCopiedMsgIndex(null), 2000);
                            }}
                            className="text-[11px] font-medium text-muted-foreground hover:text-foreground flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-muted/60 transition-colors cursor-pointer"
                            title="Copy response"
                          >
                            {copiedMsgIndex === index ? (
                              <>
                                <Check className="size-3 text-emerald-500" />
                                <span className="text-emerald-500">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="size-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Suggested Prompts on First Load */}
            {chatMessages.length <= 1 && (
              <div className="pt-2 px-1 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="size-3 text-primary" /> Suggested Questions
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Provide a summary of this meeting",
                    "What are the key action items and owners?",
                    "What decisions were made in this call?",
                    "Were any risks or blockers discussed?",
                  ].map((prompt, pIdx) => (
                    <button
                      key={pIdx}
                      type="button"
                      onClick={() => handleSendChatMessage(undefined, prompt)}
                      disabled={chatLoading}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-border/80 bg-background hover:bg-muted/60 hover:border-primary/40 text-foreground/80 hover:text-foreground transition-all text-left cursor-pointer flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
                    >
                      <span>{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Typing Loader */}
            {chatLoading && (
              <div className="flex items-start gap-2.5 max-w-[90%] mr-auto">
                <div className="size-7 rounded-lg flex items-center justify-center shrink-0 border bg-primary/10 text-primary border-primary/20">
                  <Bot className="size-3.5 animate-bounce" />
                </div>
                <div className="bg-card text-foreground border border-border rounded-xl rounded-tl-none p-3 shadow-2xs flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-foreground/30 animate-bounce" />
                  <span className="size-1.5 rounded-full bg-foreground/30 animate-bounce [animation-delay:0.2s]" />
                  <span className="size-1.5 rounded-full bg-foreground/30 animate-bounce [animation-delay:0.4s]" />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Input */}
          <form
            onSubmit={handleSendChatMessage}
            className="px-4 py-3 border-t border-border bg-card flex items-center gap-2 shrink-0"
          >
            <Input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about this meeting..."
              className="h-9 text-sm bg-muted/30 focus-visible:ring-primary focus-visible:ring-1"
              disabled={chatLoading}
            />
            <Button
              type="submit"
              size="icon"
              className="size-8 rounded-lg cursor-pointer shrink-0"
              disabled={!chatInput.trim() || chatLoading}
            >
              <Send className="size-3.5" />
            </Button>
          </form>
        </TabsContent>

        {/* SUMMARY TAB */}
        <TabsContent value="summary" className="flex-1 overflow-y-auto p-5 focus-visible:ring-0 m-0 space-y-4">
          {!isReadOnly && (
            <div className="flex items-center gap-2">
              {meeting.summaryMarkdown && !meeting.summaryMarkdown.includes("Note") && (
                <Button
                  onClick={handleDraftEmail}
                  className="flex-1 flex items-center justify-center gap-2 bg-primary/10 text-primary border border-primary/20 hover:bg-primary hover:text-primary-foreground transition-all h-9 text-sm font-semibold rounded-lg cursor-pointer"
                >
                  <Mail className="size-3.5" /> Draft Follow-up Email
                </Button>
              )}
              <Button
                onClick={handleGenerateSummary}
                disabled={isGeneratingSummary}
                variant="outline"
                className={`flex items-center justify-center gap-2 h-9 text-xs font-semibold rounded-lg cursor-pointer transition-all ${
                  !meeting.summaryMarkdown || meeting.summaryMarkdown.includes("Note")
                    ? "w-full bg-primary text-primary-foreground hover:bg-primary/90"
                    : "hover:border-primary/40 hover:bg-primary/5"
                }`}
                title="Generate or update AI executive summary"
              >
                {isGeneratingSummary ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Sparkles className="size-3.5" />
                )}
                <span>{isGeneratingSummary ? "Generating AI Summary..." : (!meeting.summaryMarkdown || meeting.summaryMarkdown.includes("Note") ? "Generate AI Summary" : "Regenerate")}</span>
              </Button>
            </div>
          )}
          <div className="prose prose-sm dark:prose-invert max-w-none text-foreground/90">
            {meeting.summaryMarkdown ? (
              <div className="text-[15px] leading-relaxed space-y-4">
                <ReactMarkdown
                  components={{
                    h1: ({ node, ...props }) => <h1 className="text-xl font-extrabold text-foreground mt-6 mb-3 border-b border-border/80 pb-2" {...props} />,
                    h2: ({ node, ...props }) => <h2 className="text-lg font-bold text-foreground mt-5 mb-2.5 border-b border-border/40 pb-1" {...props} />,
                    h3: ({ node, ...props }) => <h3 className="text-base font-bold text-foreground mt-4 mb-2" {...props} />,
                    p: ({ node, ...props }) => <p className="mb-3 text-foreground/80 leading-relaxed" {...props} />,
                    ul: ({ node, ...props }) => <ul className="list-disc pl-5 mb-3.5 space-y-1.5 text-foreground/80" {...props} />,
                    ol: ({ node, ...props }) => <ol className="list-decimal pl-5 mb-3.5 space-y-1.5 text-foreground/80" {...props} />,
                    li: ({ node, ...props }) => <li className="pl-0.5" {...props} />,
                    strong: ({ node, ...props }) => <strong className="font-bold text-foreground" {...props} />,
                    em: ({ node, ...props }) => <em className="italic text-foreground/90" {...props} />,
                  }}
                >
                  {meeting.summaryMarkdown}
                </ReactMarkdown>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-center space-y-3">
                <p className="text-[14px] text-muted-foreground">
                  {insightsPending
                    ? "Writing the summary. You can read the transcript in the meantime."
                    : "Executive summary has not been generated yet."}
                </p>
                <Button
                  onClick={handleGenerateSummary}
                  disabled={isGeneratingSummary}
                  size="sm"
                  className="cursor-pointer gap-2"
                >
                  {isGeneratingSummary ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                  Generate AI Summary
                </Button>
              </div>
            )}
          </div>
        </TabsContent>

        {}
        <TabsContent value="actions" className="flex-1 overflow-y-auto p-5 focus-visible:ring-0 m-0">
          <h3 className="text-base font-bold text-foreground border-b border-border pb-2 mb-4 flex items-center justify-between">
            <span>Action Item Tracker</span>
            <span className="text-xs font-normal text-muted-foreground">
              {actionItems.filter((a) => a.status === "COMPLETED").length}/{actionItems.length} completed
            </span>
          </h3>
          
          {actionItems.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {insightsPending ? "Looking for action items..." : "No action items extracted from this meeting."}
            </p>
          ) : (
            <div className="space-y-3">
              {actionItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3 rounded-lg border border-border bg-card p-3 shadow-xs hover:border-primary/30 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={item.status === "COMPLETED"}
                    onChange={() => {
                      if (!isReadOnly) {
                        handleToggleActionItem(item.id, item.status);
                      }
                    }}
                    disabled={isReadOnly}
                    className="mt-1 size-4 shrink-0 rounded border-input text-primary focus:ring-ring disabled:opacity-75"
                  />
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm leading-relaxed text-foreground ${
                      item.status === "COMPLETED" ? "line-through text-muted-foreground" : ""
                    }`}>
                      {item.taskDescription}
                    </p>
                    {item.assigneeName && (
                      <span className="mt-1 inline-flex items-center rounded-full bg-secondary/80 px-2 py-0.5 text-xs font-medium text-secondary-foreground border border-border">
                        {item.assigneeName}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

      </Tabs>
    );
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-background">
      {}
      {/* Media Player: hidden when video is visible in the studio screen or for YouTube streams */}
      {youtubeVideoId || (isVideoMedia && showVideo) ? null : (
        <video
          ref={audioRef}
          src={getOptimizedAudioUrl(meeting.audioUrl, meeting.shareToken)}
          preload="auto"
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => {
            setIsBuffering(false);
            setIsPlaying(true);
          }}
          onCanPlay={() => setIsBuffering(false)}
          onSeeking={() => setIsBuffering(true)}
          onSeeked={() => setIsBuffering(false)}
          onEnded={() => {
            setIsPlaying(false);
            setIsBuffering(false);
          }}
          crossOrigin="anonymous"
          className="hidden"
        />
      )}

      {}
      <div className="flex flex-1 overflow-hidden">
        
        {}
        <div className="flex-1 flex flex-col border-r border-border overflow-hidden">
          
          {}
          {/* Header Topbar */}
          {/* On phones and tablets this wraps into two rows: title and actions, then search and toggles. */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-3 py-2 shrink-0 lg:flex-nowrap lg:justify-between lg:gap-4 lg:px-6 lg:py-3">
            <div className="order-1 flex min-w-0 flex-1 items-center gap-1 lg:order-none lg:flex-initial lg:gap-2">
              {!isReadOnly && (
                <Button variant="ghost" size="icon" asChild className="size-10 shrink-0 lg:size-8">
                  <Link href={`/workspace/${workspaceSlug}/meetings`} aria-label="Back to meetings">
                    <ChevronLeft className="size-5 lg:size-4" />
                  </Link>
                </Button>
              )}
              {/* On most desktops the bar above already shows the title, and this row needs the space. */}
              <h2 className={`truncate text-[15px] font-semibold text-foreground lg:max-w-xs lg:text-sm ${isReadOnly ? "" : "lg:hidden 2xl:block"}`}>
                {meeting.title}
              </h2>
            </div>
            <div aria-hidden className="order-3 h-0 basis-full lg:hidden" />
            
            <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:items-center lg:justify-end lg:gap-2">
              {/* Auto Scroll Toggle */}
              <Button
                onClick={() => setAutoScroll(!autoScroll)}
                variant="ghost"
                size="sm"
                className={`order-5 h-9 text-xs flex items-center gap-1.5 cursor-pointer px-2.5 rounded-lg border shrink-0 transition-all lg:order-none lg:h-8 ${
                  autoScroll
                    ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/15"
                    : "bg-card text-muted-foreground border-border hover:bg-muted/10"
                }`}
                title="Toggle Auto-Scroll active text into view"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  {autoScroll && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>}
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${autoScroll ? "bg-primary" : "bg-muted-foreground/60"}`}></span>
                </span>
                <span className="text-[11px] font-semibold lg:max-xl:hidden">Follow<span className="hidden xl:inline"> Text</span></span>
              </Button>

              {/* Toggle Video Player if Video Recording */}
              {isVideoMedia && (
                <Button
                  onClick={() => setShowVideo(!showVideo)}
                  variant="ghost"
                  size="sm"
                  className={`order-5 h-9 text-xs flex items-center gap-1.5 cursor-pointer px-2.5 rounded-lg border shrink-0 transition-all lg:order-none lg:h-8 ${
                    showVideo
                      ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30 hover:bg-purple-500/15"
                      : "bg-card text-muted-foreground border-border hover:bg-muted/10"
                  }`}
                  title="Toggle Video Screen"
                >
                  <Video className="size-3.5 text-purple-500" />
                  <span className="text-[11px] font-semibold hidden sm:inline">{showVideo ? "Hide Video" : "Show Video"}</span>
                </Button>
              )}

              {/* Search Bar with dedicated responsive width and focus expansion */}
              <div className="relative order-4 min-w-0 flex-1 transition-all lg:order-none lg:w-64 lg:flex-initial lg:focus-within:w-72">
                <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder="Search transcript..."
                  className="pl-8 pr-7 h-9 text-xs bg-card w-full lg:h-8"
                  value={searchInputValue}
                  onChange={(e) => setSearchInputValue(e.target.value)}
                />
                {searchInputValue && (
                  <button
                    onClick={() => {
                      setSearchInputValue("");
                      setDebouncedSearchQuery("");
                      setIsSearching(false);
                    }}
                    className="absolute right-0 top-1/2 size-8 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs font-bold rounded-full flex items-center justify-center cursor-pointer"
                    title="Clear search"
                  >
                    ×
                  </button>
                )}
              </div>

              {}
              {!isReadOnly && activeUsers.length > 0 && (
                <div className="hidden items-center gap-1 shrink-0 xl:flex">
                  <div className="flex -space-x-1.5 overflow-hidden">
                    {activeUsers.slice(0, 3).map((user) => (
                      <Avatar key={user.id} className="size-6 border-2 border-background ring-1 ring-border shadow-xs" title={user.name}>
                        <AvatarImage src={user.image || undefined} alt={user.name} />
                        <AvatarFallback className="text-[8px] font-bold bg-primary/10 text-primary">
                          {getInitials(user.name)}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                  </div>
                  {activeUsers.length > 3 && (
                    <span className="text-[10px] font-bold text-muted-foreground bg-muted border border-border px-1.5 py-0.5 rounded-full shrink-0">
                      +{activeUsers.length - 3}
                    </span>
                  )}
                  <span className="h-4 w-px bg-border mx-1" />
                </div>
              )}

              {}
              {!isReadOnly && (
                <Button
                  onClick={handleRetranscribe}
                  disabled={isRetranscribing}
                  variant="outline"
                  size="sm"
                  className="order-2 h-9 text-xs flex items-center gap-1.5 cursor-pointer bg-card px-2.5 border-border hover:border-primary/50 hover:bg-primary/5 transition-all text-foreground lg:order-none lg:h-8"
                  aria-label="Re-transcribe"
                  title="Transcribe this recording again"
                >
                  {isRetranscribing ? (
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                  ) : (
                    <Sparkles className="size-3.5 text-primary" />
                  )}
                  <span className="hidden 2xl:inline font-medium">Re-transcribe</span>
                </Button>
              )}

              {!isReadOnly && (
                <div className="relative order-2 lg:order-none">
                  <Button
                    onClick={() => setShowShareMenu(!showShareMenu)}
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs flex items-center gap-1.5 cursor-pointer bg-card px-2.5 lg:h-8"
                    aria-label="Share"
                    title="Share Meeting"
                  >
                    <Share className="size-3.5 text-muted-foreground" />
                    <span className="hidden 2xl:inline">Share</span>
                  </Button>

                  {showShareMenu && (
                    <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] max-sm:-right-11 rounded-xl border border-border bg-card p-4 shadow-lg z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                      <div className="space-y-4">
                        <div className="flex items-center justify-between border-b border-border pb-2.5">
                          <span className="text-xs font-bold text-foreground">Share this meeting</span>
                          <button
                            onClick={() => setShowShareMenu(false)}
                            className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer px-1.5 py-0.5 rounded hover:bg-muted font-semibold"
                          >
                            Done
                          </button>
                        </div>

                        {}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {isPublic ? (
                              <Globe className="size-4 text-green-600 animate-pulse" />
                            ) : (
                              <Lock className="size-4 text-muted-foreground" />
                            )}
                            <div className="flex flex-col">
                              <span className="text-xs font-semibold text-foreground">Public Access</span>
                              <span className="text-[10px] text-muted-foreground">Anyone with the link can view</span>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={isPublic}
                            onChange={handleToggleShare}
                            className="size-4 rounded border-input text-primary focus:ring-ring cursor-pointer"
                          />
                        </div>

                        {}
                        {isPublic && (
                          <div className="space-y-1.5 pt-2 border-t border-border">
                            <Label className="text-[10px] font-bold text-muted-foreground">Share Link</Label>
                            <div className="flex gap-1">
                              <Input
                                readOnly
                                value={getShareLink()}
                                className="h-7 text-[10px] bg-muted/40 font-mono"
                              />
                              <Button
                                onClick={handleCopyShareLink}
                                size="sm"
                                className="h-7 text-[10px] px-2 rounded-lg cursor-pointer shrink-0"
                              >
                                {copiedShareLink ? "Copied" : "Copy"}
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Export Feature */}
              {!isReadOnly && (
                <Button
                  onClick={() => setIsExportModalOpen(true)}
                  variant="outline"
                  size="sm"
                  className="order-2 h-9 text-xs flex items-center gap-1.5 cursor-pointer bg-card px-2.5 rounded-lg border-border hover:border-primary/50 hover:bg-primary/5 transition-all text-foreground shadow-xs lg:order-none lg:h-8"
                  aria-label="Export"
                  title="Export Meeting Document (.doc, .pdf, .md) for MoM & AI Analysis"
                >
                  <Download className="size-3.5 text-primary" />
                  <span className="hidden 2xl:inline font-semibold">Export</span>
                </Button>
              )}
            </div>
          </div>

          {}
          {allSpeakers.length > 1 && (
            <div className="flex items-center gap-2 px-3 py-2.5 bg-muted/10 border-b border-border shrink-0 text-xs overflow-x-auto scrollbar-none lg:px-6">
              <span className="hidden text-muted-foreground font-semibold shrink-0 mr-1 lg:inline">Filter speakers:</span>
              <button
                onClick={() => setSelectedSpeakers([])}
                className={`px-3 py-1 pointer-coarse:py-2 rounded-full font-bold transition-all shrink-0 cursor-pointer ${
                  selectedSpeakers.length === 0
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-secondary text-secondary-foreground hover:bg-muted"
                }`}
              >
                All ({allSpeakers.length})
              </button>
              {allSpeakers.map((sp) => {
                const isSelected = selectedSpeakers.includes(sp.id);
                const isCurrentlySpeaking = segments[activeSegmentIndex]?.speakerId === sp.id;
                return (
                  <button
                    key={sp.id}
                    onClick={() => {
                      setSelectedSpeakers((prev) =>
                        prev.includes(sp.id)
                          ? prev.filter((id) => id !== sp.id)
                          : [...prev, sp.id]
                      );
                    }}
                    className={`px-3 py-1 pointer-coarse:py-2 rounded-full font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 border text-xs ${
                      isCurrentlySpeaking
                        ? "ring-2 ring-primary ring-offset-1 scale-[1.02] shadow-xs"
                        : ""
                    }`}
                    style={{
                      backgroundColor: isSelected ? sp.colors.bg : (isCurrentlySpeaking ? sp.colors.bg : "transparent"),
                      color: isSelected ? sp.colors.text : (isCurrentlySpeaking ? sp.colors.text : "inherit"),
                      borderColor: isCurrentlySpeaking ? sp.colors.text : (isSelected ? sp.colors.border : "hsl(var(--border))")
                    }}
                  >
                    <span className={`size-2 rounded-full shrink-0 ${isCurrentlySpeaking ? "animate-pulse" : ""}`} style={{ backgroundColor: sp.colors.text }} />
                    <span>{sp.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {}
          <div
            ref={transcriptContainerRef}
            className="flex-1 overflow-y-auto px-3 py-4 space-y-3 relative lg:px-6 lg:py-6 lg:space-y-6"
          >
            {/* ─── Synchronized Video Studio Screen ─── */}
            {isVideoMedia && showVideo && (
              <div className="mb-6 overflow-hidden rounded-2xl border border-border/80 bg-black/95 shadow-2xl relative group shrink-0">
                <div className="relative aspect-video max-h-[380px] w-full flex items-center justify-center bg-black/95">
                  {youtubeVideoId ? (
                    <iframe
                      id="yt-studio-player"
                      src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?enablejsapi=1&origin=${typeof window !== "undefined" ? encodeURIComponent(window.location.origin) : ""}&rel=0&modestbranding=1`}
                      title={meeting.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      className="w-full h-full rounded-2xl border-0"
                    />
                  ) : (
                    <>
                      <video
                        ref={audioRef}
                        src={getOptimizedAudioUrl(meeting.audioUrl, meeting.shareToken)}
                        preload="auto"
                        onTimeUpdate={handleTimeUpdate}
                        onLoadedMetadata={handleLoadedMetadata}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onWaiting={() => setIsBuffering(true)}
                        onPlaying={() => {
                          setIsBuffering(false);
                          setIsPlaying(true);
                        }}
                        onCanPlay={() => setIsBuffering(false)}
                        onSeeking={() => setIsBuffering(true)}
                        onSeeked={() => setIsBuffering(false)}
                        onEnded={() => {
                          setIsPlaying(false);
                          setIsBuffering(false);
                        }}
                        crossOrigin="anonymous"
                        className="w-full h-full object-contain cursor-pointer"
                        onClick={togglePlay}
                      />

                      {/* Play/Pause Overlay when Paused */}
                      {!isPlaying && (
                        <div
                          onClick={togglePlay}
                          className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[1px] cursor-pointer transition-all hover:bg-black/20"
                        >
                          <div className="flex size-14 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md border border-white/30 shadow-2xl hover:scale-110 transition-transform">
                            <Play className="size-6 ml-1 fill-white" />
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* Badges */}
                  <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
                    {youtubeVideoId ? (
                      <span className="px-2.5 py-1 rounded-full bg-red-600/90 backdrop-blur-md text-[10px] font-bold text-white border border-red-400/30 flex items-center gap-1.5 shadow-lg">
                        <span className="size-1.5 rounded-full bg-white animate-pulse" />
                        YOUTUBE STREAM
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-md text-[10px] font-bold text-white border border-white/15 flex items-center gap-1.5 shadow-lg">
                        <span className="size-1.5 rounded-full bg-purple-500 animate-pulse" />
                        VIDEO RECORDING
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {}
            {isSearching && (
              <div className="sticky top-0 z-30 -mx-3 -mt-4 mb-4 px-3 pt-3 pb-2.5 lg:-mx-6 lg:-mt-6 lg:px-6 bg-background/95 backdrop-blur-md border-b border-primary/20 shadow-xs animate-in fade-in duration-150">
                <div className="flex items-center justify-between text-xs text-primary font-semibold mb-1.5">
                  <span className="flex items-center gap-2">
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                    Searching transcript for &ldquo;<span className="font-bold">{searchInputValue}</span>&rdquo;...
                  </span>
                  <span className="text-[10px] text-muted-foreground font-mono">Filtering {segments.length} sentences</span>
                </div>
                {}
                <div className="h-1.5 w-full bg-primary/15 rounded-full overflow-hidden relative">
                  <div className="h-full bg-primary rounded-full animate-pulse w-full" />
                </div>
              </div>
            )}

            {}
            {!isSearching && debouncedSearchQuery.length >= 2 && (
              <div className="sticky top-0 z-30 -mx-3 -mt-4 mb-4 px-3 py-2.5 lg:-mx-6 lg:-mt-6 lg:px-6 bg-background/95 backdrop-blur-md border-b border-border flex items-center justify-between shadow-xs animate-in fade-in duration-150">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    Found <span className="text-primary font-bold">{filteredSegments.length}</span> matching {filteredSegments.length === 1 ? "sentence" : "sentences"} for &ldquo;<span className="text-primary font-bold">{debouncedSearchQuery}</span>&rdquo;
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSearchInputValue("");
                    setDebouncedSearchQuery("");
                    setIsSearching(false);
                  }}
                  className="h-6 text-xs px-2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Clear search
                </Button>
              </div>
            )}

            {}
            {!isSearching && debouncedSearchQuery.length >= 2 && filteredSegments.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground space-y-3">
                <div className="p-3 bg-muted/40 rounded-full border border-border">
                  <Search className="size-6 text-muted-foreground" />
                </div>
                <p className="text-sm font-semibold text-foreground">No sentences found matching &ldquo;{debouncedSearchQuery}&rdquo;</p>
                <p className="text-xs text-muted-foreground max-w-sm">Try searching for a different keyword, sentence fragment, or speaker name.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearchInputValue("");
                    setDebouncedSearchQuery("");
                  }}
                  className="text-xs h-8 cursor-pointer"
                >
                  Reset search
                </Button>
              </div>
            )}

            {filteredSegments.map((seg) => {
              const isActive = segments[activeSegmentIndex]?.id === seg.id;
              const displayName = speakerMap[seg.speakerId] || seg.speakerId;
              const colors = getSpeakerColor(seg.speakerId);
              
              const highlightClasses =
                seg.highlightColor === "yellow" ? "bg-yellow-500/10 border-yellow-500/35 ring-yellow-500/10 border-l-4 border-l-yellow-500"
                : seg.highlightColor === "pink" ? "bg-pink-500/10 border-pink-500/35 ring-pink-500/10 border-l-4 border-l-pink-500"
                : seg.highlightColor === "green" ? "bg-emerald-500/10 border-emerald-500/35 ring-emerald-500/10 border-l-4 border-l-emerald-500"
                : seg.highlightColor === "blue" ? "bg-sky-500/10 border-sky-500/35 ring-sky-500/10 border-l-4 border-l-sky-500"
                : isActive
                ? "border-primary/50 bg-primary/10 shadow-[0_0_24px_rgba(59,130,246,0.12)] ring-1 ring-primary/30 border-l-4 border-l-primary scale-[1.008]"
                : "border-transparent hover:bg-card/70 hover:border-border/50";

              return (
                <div
                  key={seg.id}
                  id={`segment-${seg.id}`}
                  onClick={() => {
                    if (window.matchMedia("(pointer: coarse)").matches) setTappedSegmentId(seg.id);
                  }}
                  className={`group flex items-start gap-3 rounded-xl p-3 border transition-all duration-200 lg:gap-4 ${highlightClasses}`}
                >
                  {}
                  <button
                    onClick={() => seekToAndPlay(seg.startTime)}
                    className={`group/avatar flex size-9 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 shadow-xs cursor-pointer text-xs font-bold font-mono relative overflow-hidden ${
                      isActive && isPlaying
                        ? "bg-primary text-primary-foreground border-primary ring-2 ring-primary/30 scale-105"
                        : isActive
                        ? "bg-primary/20 text-primary border-primary/50"
                        : "hover:scale-105"
                    }`}
                    style={
                      !isActive
                        ? {
                            backgroundColor: colors.bg,
                            color: colors.text,
                            borderColor: colors.border,
                          }
                        : undefined
                    }
                    title={isActive && isPlaying ? "Pause audio" : "Play from this sentence"}
                  >
                    {}
                    {isActive && isPlaying ? (
                      <div className="flex items-center justify-center w-full h-full">
                        <span className="group-hover/avatar:hidden flex items-end justify-center gap-0.5 h-3.5">
                          <span className="w-0.5 h-3 bg-current rounded-full animate-bounce [animation-delay:-0.3s]" />
                          <span className="w-0.5 h-3.5 bg-current rounded-full animate-bounce [animation-delay:-0.15s]" />
                          <span className="w-0.5 h-2 bg-current rounded-full animate-bounce" />
                        </span>
                        <Pause className="size-3.5 fill-current hidden group-hover/avatar:block" />
                      </div>
                    ) : (
                      <div className="flex items-center justify-center w-full h-full">
                        <span className="group-hover/avatar:hidden">
                          {getInitials(displayName)}
                        </span>
                        <Play className="size-3.5 fill-current ml-0.5 hidden group-hover/avatar:block" />
                      </div>
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/40 pb-1.5 mb-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        {}
                        {!isReadOnly && editingSpeakerId === seg.speakerId ? (
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <Input
                              className="h-7 text-xs bg-card px-2 py-1 max-w-[120px]"
                              value={editingSpeakerName}
                              onChange={(e) => setEditingSpeakerName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleRenameSpeaker(seg.speakerId);
                                if (e.key === "Escape") setEditingSpeakerId(null);
                              }}
                              autoFocus
                            />
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7 rounded-md cursor-pointer hover:bg-muted text-green-600"
                              onClick={() => handleRenameSpeaker(seg.speakerId)}
                            >
                              <Check className="size-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <button
                            onDoubleClick={() => {
                              if (!isReadOnly) {
                                setEditingSpeakerId(seg.speakerId);
                                setEditingSpeakerName(displayName);
                              }
                            }}
                            className={`truncate font-bold text-xs hover:text-primary transition-colors cursor-pointer ${
                              isActive ? "text-primary scale-[1.02] transform origin-left" : "text-foreground"
                            }`}
                          >
                            {displayName}
                          </button>
                        )}

                        {}
                        <button
                          onClick={() => seekTo(seg.startTime)}
                          className="text-xs text-primary font-medium hover:underline bg-primary/10 px-1.5 py-0.5 rounded"
                        >
                          {formatTime(seg.startTime)}
                        </button>

                        {}
                        {seg.sentiment && (
                          <span
                            className={`size-2 rounded-full shrink-0 ${
                              seg.sentiment === "positive"
                                ? "bg-emerald-500"
                                : seg.sentiment === "negative"
                                ? "bg-rose-500"
                                : "bg-muted-foreground/40"
                            }`}
                            title={`Sentiment: ${seg.sentiment}`}
                          />
                        )}
                      </div>

                      {}
                      {!isReadOnly && (
                        <div
                          className={`items-center gap-1.5 transition-opacity max-lg:w-full max-lg:flex-wrap ${
                            tappedSegmentId === seg.id
                              ? "flex animate-in fade-in slide-in-from-top-1 duration-200"
                              : "hidden opacity-0 group-hover:opacity-100 lg:flex"
                          }`}
                        >
                          {}
                          <button
                            onClick={() =>
                              setClipperState({
                                isOpen: true,
                                startTime: seg.startTime,
                                endTime: seg.endTime,
                                text: seg.text,
                                speakerName: displayName,
                              })
                            }
                            className="h-9 px-3 text-xs font-bold gap-1 rounded-md border border-border bg-card hover:bg-primary/10 hover:text-primary hover:border-primary/30 transition-colors flex items-center cursor-pointer shadow-2xs lg:h-6 lg:px-2 lg:text-[10px]"
                            title="Create Shareable Audio Clip"
                          >
                            <Scissors className="size-3 text-primary" />
                            <span>Clip</span>
                          </button>

                          {}
                          <div className="flex h-9 items-center gap-2 border border-border bg-card px-2 rounded-lg shadow-2xs lg:h-auto lg:gap-1 lg:px-1.5 lg:py-0.5">
                            <button
                              onClick={() => handleSaveHighlight(seg.id, "yellow")}
                              className={`size-5 lg:size-3 rounded-full bg-yellow-400 hover:scale-125 transition-transform cursor-pointer border ${
                                seg.highlightColor === "yellow" ? "ring-2 ring-primary ring-offset-1" : "border-border/30"
                              }`}
                              title="Highlight Yellow"
                            />
                            <button
                              onClick={() => handleSaveHighlight(seg.id, "pink")}
                              className={`size-5 lg:size-3 rounded-full bg-pink-400 hover:scale-125 transition-transform cursor-pointer border ${
                                seg.highlightColor === "pink" ? "ring-2 ring-primary ring-offset-1" : "border-border/30"
                              }`}
                              title="Highlight Pink"
                            />
                            <button
                              onClick={() => handleSaveHighlight(seg.id, "green")}
                              className={`size-5 lg:size-3 rounded-full bg-emerald-400 hover:scale-125 transition-transform cursor-pointer border ${
                                seg.highlightColor === "green" ? "ring-2 ring-primary ring-offset-1" : "border-border/30"
                              }`}
                              title="Highlight Green"
                            />
                            <button
                              onClick={() => handleSaveHighlight(seg.id, "blue")}
                              className={`size-5 lg:size-3 rounded-full bg-sky-400 hover:scale-125 transition-transform cursor-pointer border ${
                                seg.highlightColor === "blue" ? "ring-2 ring-primary ring-offset-1" : "border-border/30"
                              }`}
                              title="Highlight Blue"
                            />
                            {seg.highlightColor && (
                              <button
                                onClick={() => handleSaveHighlight(seg.id, null)}
                                className="size-5 lg:size-3 rounded-full bg-muted border border-border hover:bg-muted-foreground/30 flex items-center justify-center cursor-pointer"
                                title="Clear Highlight"
                              >
                                <Trash2 className="size-2 text-muted-foreground" />
                              </button>
                            )}
                          </div>

                          {}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setEditingNoteSegmentId(seg.id);
                              setEditingNoteText(seg.noteText || "");
                            }}
                            className={`size-9 lg:size-6 rounded-md cursor-pointer hover:bg-muted ${
                              seg.noteText ? "text-primary bg-primary/5" : "text-muted-foreground"
                            }`}
                            title={seg.noteText ? "Edit sticky note" : "Add sticky note"}
                          >
                            <MessageSquare className="size-3" />
                          </Button>

                          {}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setEditingSegmentId(seg.id);
                              setEditingSegmentText(seg.text);
                            }}
                            className="size-9 lg:size-6 rounded-md cursor-pointer hover:bg-muted text-muted-foreground"
                            title="Edit text"
                          >
                            <Edit2 className="size-3" />
                          </Button>
                        </div>
                      )}
                    </div>

                    {}
                    <div className="mt-1.5 text-sm text-foreground/90 leading-relaxed">
                      {}
                      {!isReadOnly && editingSegmentId === seg.id ? (
                        <div className="flex flex-col gap-2 mt-2">
                          <textarea
                            className="text-sm bg-card p-3 resize-none w-full border border-input rounded-md"
                            value={editingSegmentText}
                            onChange={(e) => setEditingSegmentText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                handleEditSegment(seg.id);
                              }
                              if (e.key === "Escape") setEditingSegmentId(null);
                            }}
                            rows={2}
                            autoFocus
                          />
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditingSegmentId(null)}
                              className="h-7 text-xs rounded-lg cursor-pointer"
                            >
                              Cancel
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleEditSegment(seg.id)}
                              className="h-7 text-xs rounded-lg cursor-pointer"
                            >
                              Save Changes
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p
                          onDoubleClick={() => {
                            if (!isReadOnly) {
                              setEditingSegmentId(seg.id);
                              setEditingSegmentText(seg.text);
                            }
                          }}
                          className={`text-sm leading-relaxed mt-1 text-foreground/90 ${
                            isActive ? "font-medium" : ""
                          }`}
                        >
                          {highlightMatchedText(seg.text, debouncedSearchQuery)}
                          {seg.isEdited && (
                            <span className="ml-1.5 inline-flex items-center text-[10px] text-muted-foreground select-none font-normal italic">
                              (edited)
                            </span>
                          )}
                        </p>
                      )}

                      {}
                      {seg.noteText && (
                        <div className="mt-2.5 group/note bg-yellow-500/5 dark:bg-yellow-500/10 border border-yellow-500/20 text-foreground/80 rounded-lg p-2.5 text-xs flex items-start gap-1.5 shadow-2xs transition-all duration-200 hover:border-yellow-500/40 hover:bg-yellow-500/8">
                          <span className="text-yellow-600 shrink-0 text-sm">💡</span>
                          <div className="flex-1 min-w-0">
                            <span className="font-bold text-[10px] uppercase tracking-wider text-yellow-600 block mb-0.5">Sticky Note</span>
                            <p className="leading-relaxed select-text">{seg.noteText}</p>
                          </div>
                          {!isReadOnly && (
                            <div className="flex items-center gap-0.5 shrink-0 ml-1 opacity-0 group-hover/note:opacity-100 pointer-coarse:opacity-100 transition-opacity duration-150">
                              {}
                              <button
                                onClick={() => {
                                  setEditingNoteSegmentId(seg.id);
                                  setEditingNoteText(seg.noteText || "");
                                }}
                                title="Edit note"
                                className="p-1 rounded hover:bg-yellow-500/15 text-yellow-600 hover:text-yellow-700 transition-colors cursor-pointer"
                              >
                                <Edit2 className="size-3" />
                              </button>
                              {}
                              <button
                                onClick={() => handleDeleteNote(seg.id)}
                                title="Delete note"
                                className="p-1 rounded hover:bg-rose-500/15 text-yellow-600/60 hover:text-rose-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="size-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {}
                      {!isReadOnly && editingNoteSegmentId === seg.id && (
                        <div className="mt-2.5 border border-border bg-card rounded-lg p-3 space-y-2">
                          <Label className="text-[10px] font-bold text-muted-foreground">Add annotation comment</Label>
                          <textarea
                            className="w-full text-xs bg-muted/40 border border-border rounded p-2 focus:outline-none focus:ring-1 focus:ring-primary min-h-[60px]"
                            placeholder="Type sticky note details..."
                            value={editingNoteText}
                            onChange={(e) => setEditingNoteText(e.target.value)}
                          />
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditingNoteSegmentId(null)}
                              className="h-7 text-xs rounded hover:bg-muted"
                            >
                              Cancel
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleSaveNote(seg.id)}
                              className="h-7 text-xs rounded bg-primary text-primary-foreground hover:bg-primary/95"
                            >
                              Save Note
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

        </div>

        {}
        <div className="hidden w-[380px] flex-col border-l border-border bg-muted/10 overflow-hidden lg:flex xl:w-[480px]">
          {renderInsightsDashboard()}
        </div>

      </div>

      {}
      <Drawer open={mobileInsightsOpen} onOpenChange={setMobileInsightsOpen}>
        <DrawerContent className="h-[82dvh] max-h-[82dvh]! rounded-t-3xl! border-border bg-card lg:hidden">
          <DrawerTitle className="px-5 pb-2 pt-3 text-base font-bold">Insights</DrawerTitle>
          <DrawerDescription className="sr-only">Summary, chapters and action items of this meeting</DrawerDescription>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden pb-safe">{renderInsightsDashboard()}</div>
        </DrawerContent>
      </Drawer>

      {/* Phones: timeline on top, buttons below. Desktops: one row. */}
      <footer className="shrink-0 border-t border-border bg-card px-4 pb-safe lg:px-6">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-1 py-2 lg:flex lg:h-20 lg:justify-between lg:gap-4 lg:py-0">
        
        {}
        <div className="col-start-2 row-start-2 flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 lg:gap-1.5">
            <Button
              onClick={skipBackward}
              variant="ghost"
              size="icon"
              className="size-10 rounded-full text-muted-foreground hover:text-foreground cursor-pointer lg:size-8"
              aria-label="Back 10 seconds"
              title="Skip backward 10s (ArrowLeft)"
            >
              <RotateCcw className="size-4.5" />
            </Button>

            <Button
              onClick={togglePlay}
              size="icon"
              className="size-12 rounded-full bg-primary text-primary-foreground hover:bg-primary/95 flex items-center justify-center shrink-0 shadow cursor-pointer transition-transform active:scale-95"
              aria-label={isPlaying ? "Pause" : "Play"}
              title="Play/Pause (Spacebar)"
            >
              {isBuffering ? (
                <Loader2 className="size-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="size-5 fill-current" />
              ) : (
                <Play className="size-5 fill-current ml-0.5" />
              )}
            </Button>

            <Button
              onClick={skipForward}
              variant="ghost"
              size="icon"
              className="size-10 rounded-full text-muted-foreground hover:text-foreground cursor-pointer lg:size-8"
              aria-label="Forward 10 seconds"
              title="Skip forward 10s (ArrowRight)"
            >
              <RotateCw className="size-4.5" />
            </Button>
          </div>
          
          <div className="hidden min-w-0 lg:block">
            <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Currently Playing</p>
            <p className="text-xs font-semibold truncate text-foreground w-[150px]" title={meeting.title}>{meeting.title}</p>
          </div>
        </div>

        {}
        <div className="col-span-3 row-start-1 flex w-full flex-1 items-center gap-2 lg:gap-3">
          <span className="text-xs font-semibold font-mono text-muted-foreground min-w-[42px] lg:min-w-[54px] text-right shrink-0 select-none">
            {formatTime(currentTime)}
          </span>
          
          <div className="relative flex-1 flex items-center h-11">
            <ModernWaveformVisualizer
              waveformBars={waveformBars}
              currentTime={currentTime}
              audioDuration={audioDuration}
              chapters={chapters}
              onSeek={seekTo}
            />
          </div>

          <span className="text-xs font-semibold font-mono text-muted-foreground min-w-[42px] lg:min-w-[54px] shrink-0 select-none">
            {formatTime(audioDuration)}
          </span>
        </div>

        {/* Playback Speed & Volume */}
        <div className="col-start-1 row-start-2 flex items-center gap-2 shrink-0">
          <Button
            onClick={togglePlaybackSpeed}
            variant="outline"
            size="sm"
            className="h-9 min-w-12 px-2 text-xs lg:h-8 lg:min-w-0 font-mono font-bold rounded-lg border-border bg-card hover:bg-muted text-foreground cursor-pointer transition-all shrink-0"
            title="Change Playback Speed (1x, 1.25x, 1.5x, 2x, 0.75x)"
          >
            {playbackSpeed}x
          </Button>
          {/* Phones have their own volume buttons */}
          <div className="hidden lg:block">
            <VolumeControl ref={volumeControlRef} audioRef={audioRef} initialVolume={0.8} />
          </div>
        </div>

        <Button
          onClick={() => setMobileInsightsOpen(true)}
          size="sm"
          className="col-start-3 row-start-2 h-9 gap-1.5 justify-self-end rounded-lg px-3 text-xs font-semibold lg:hidden"
        >
          <Sparkles className="size-3.5" />
          Insights
        </Button>
      </div>

      </footer>

      {}
      {isDraftingEmail && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col h-[500px] max-h-[85vh] animate-in zoom-in-95 duration-200">
            
            {}
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/20 shrink-0">
              <div className="flex items-center gap-2">
                <Mail className="size-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground">AI Email Draftsman</h3>
              </div>
              <button
                onClick={() => setIsDraftingEmail(false)}
                className="text-muted-foreground hover:text-foreground cursor-pointer text-sm font-semibold p-1 hover:bg-muted rounded-md transition-colors"
              >
                Close
              </button>
            </div>

            {}
            <div className="flex-1 overflow-y-auto p-5">
              {draftLoading ? (
                <div className="flex flex-col items-center justify-center h-full space-y-3">
                  <Loader2 className="size-8 text-primary animate-spin" />
                  <p className="text-xs text-muted-foreground font-medium">Gemini is drafting your email...</p>
                </div>
              ) : (
                <pre className="text-xs font-sans text-foreground whitespace-pre-wrap leading-relaxed select-text bg-muted/40 p-4 border border-border rounded-lg h-full overflow-y-auto select-all">
                  {emailDraft}
                </pre>
              )}
            </div>

            {}
            {!draftLoading && (
              <div className="px-5 py-3.5 border-t border-border bg-muted/20 flex items-center justify-end gap-2 shrink-0">
                <Button
                  onClick={handleCopyEmail}
                  variant="outline"
                  size="sm"
                  className="text-xs h-8 flex items-center gap-1.5 cursor-pointer"
                >
                  {isCopying ? (
                    <>
                      <Check className="size-3.5 text-green-600" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" /> Copy Draft
                    </>
                  )}
                </Button>
                <Button
                  asChild
                  size="sm"
                  className="text-xs h-8 flex items-center gap-1.5 cursor-pointer"
                  disabled={!emailDraft || emailDraft.includes("Failed")}
                >
                  <a
                    href={`mailto:?subject=${encodeURIComponent(`Follow-up: ${meeting.title}`)}&body=${encodeURIComponent(emailDraft)}`}
                  >
                    <Mail className="size-3.5" /> Open Mail App
                  </a>
                </Button>
              </div>
            )}

          </div>
        </div>
      )}

      {}
      <AudioSnippetClipperModal
        isOpen={clipperState.isOpen}
        onClose={() => setClipperState((prev) => ({ ...prev, isOpen: false }))}
        audioUrl={getOptimizedAudioUrl(meeting.audioUrl, meeting.shareToken)}
        meetingTitle={meeting.title}
        initialStartTime={clipperState.startTime}
        initialEndTime={clipperState.endTime}
        segmentText={clipperState.text}
        speakerName={clipperState.speakerName}
      />

      {/* Export Modal */}
      <MeetingExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        meeting={meeting}
        segments={segments}
        actionItems={actionItems}
        speakerMap={speakerMap}
        chapters={chapters}
        workspaceName="Workspace"
      />

    </div>
  );
}
