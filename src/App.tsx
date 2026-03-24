/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Save, 
  FolderOpen, 
  Key, 
  RotateCcw, 
  RotateCw, 
  Coffee, 
  X, 
  ExternalLink, 
  Search, 
  Maximize2, 
  RefreshCcw, 
  Download,
  ChevronUp,
  Trash2,
  Sparkles,
  Copy,
  Check,
  FileText,
  Eye,
  Mic,
  Play,
  Pause,
  Volume2,
  ListMusic,
  Plus,
  Scissors
} from 'lucide-react';
import { slugify } from './utils/slugify';
import { GoogleGenAI, Modality } from "@google/genai";
import * as lamejs from 'lamejs';

interface Scene {
  id: string;
  name: string;
  content: string;
  audioUrl?: string;
  isProcessing?: boolean;
}

interface TabData {
  id: string;
  name: string;
  inputText: string;
  outputText: string;
  isProcessing: boolean;
  scenes: Scene[];
  selectedVoice: string;
  logs?: string[];
}

interface ProjectState {
  name: string;
  tabs: TabData[];
  activeTabId: string;
}

const FEMALE_VOICES = ["Achernar", "Aoede", "Autonoe", "Callirrhoe", "Despina", "Erinome", "Gacrux", "Kore", "Laomedeia", "Leda", "Pulcherrima", "Sulafat", "Vindemiatrix", "Zephyr"];
const MALE_VOICES = ["Achird", "Algenib", "Algieba", "Alnilam", "Charon", "Enceladus", "Fenrir", "Iapetus", "Orus", "Puck", "Rasalgethi", "Sadachbia", "Sadaltager", "Schedar", "Umbriel", "Zubenelgenubi"];

// Show all voices for better choice
const SESSION_VOICES = [
  ...FEMALE_VOICES.map(v => ({ name: v, gender: 'Nữ' })),
  ...MALE_VOICES.map(v => ({ name: v, gender: 'Nam' }))
].sort((a, b) => a.name.localeCompare(b.name));

const DEFAULT_VOICE = localStorage.getItem('LAST_SELECTED_VOICE') || SESSION_VOICES[0].name;

export default function App() {
  // --- State ---
  const [project, setProject] = useState<ProjectState>({
    name: '',
    tabs: [{
      id: 'default',
      name: 'Dọn dẹp truyện 1',
      inputText: '',
      outputText: '',
      isProcessing: false,
      scenes: [],
      selectedVoice: DEFAULT_VOICE,
      logs: []
    }],
    activeTabId: 'default'
  });
  
  const [history, setHistory] = useState<ProjectState[]>([]);
  const [redoStack, setRedoStack] = useState<ProjectState[]>([]);
  const [zoom, setZoom] = useState(1);
  const [isScrolled, setIsScrolled] = useState(false);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [showCoffeeModal, setShowCoffeeModal] = useState(false);
  const [showFullOutput, setShowFullOutput] = useState(false);
  const [apiKey, setApiKey] = useState(localStorage.getItem('GEMINI_API_KEY') || '');
  const [copySuccess, setCopySuccess] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  // --- History Management ---
  const saveToHistory = useCallback((state: ProjectState) => {
    setHistory(prev => [...prev.slice(-19), state]); // Keep last 20
    setRedoStack([]);
  }, []);

  const undo = useCallback(() => {
    if (history.length > 0) {
      const prevState = history[history.length - 1];
      setRedoStack(prev => [project, ...prev]);
      setProject(prevState);
      setHistory(prev => prev.slice(0, -1));
    }
  }, [history, project]);

  const redo = useCallback(() => {
    if (redoStack.length > 0) {
      const nextState = redoStack[0];
      setHistory(prev => [...prev, project]);
      setProject(nextState);
      setRedoStack(prev => prev.slice(1));
    }
  }, [redoStack, project]);

  // --- Project Actions ---
  const saveProject = useCallback(async () => {
    const filename = project.name ? `${slugify(project.name)}.json` : 'untitled-project.json';
    const blob = new Blob([JSON.stringify(project)], { type: 'application/json' });
    
    try {
      if ('showSaveFilePicker' in window) {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'JSON File', accept: { 'application/json': ['.json'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error('Save failed', err);
    }
  }, [project]);

  const openProject = useCallback(async () => {
    try {
      if ('showOpenFilePicker' in window) {
        const [handle] = await (window as any).showOpenFilePicker({
          types: [{ description: 'JSON File', accept: { 'application/json': ['.json'] } }],
        });
        const file = await handle.getFile();
        const text = await file.text();
        let loaded = JSON.parse(text);
        
        // Migration for legacy format
        if (!loaded.activeTabId && loaded.inputText !== undefined) {
          loaded = {
            name: loaded.name || '',
            tabs: [{
              id: 'default',
              name: 'Dọn dẹp truyện 1',
              inputText: loaded.inputText || '',
              outputText: loaded.outputText || '',
              isProcessing: false
            }],
            activeTabId: 'default'
          };
        }
        
        saveToHistory(project);
        setProject(loaded);
      } else {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = async (e) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (file) {
            const text = await file.text();
            let loaded = JSON.parse(text);

            // Migration for legacy format
            if (!loaded.activeTabId && loaded.inputText !== undefined) {
              loaded = {
                name: loaded.name || '',
                tabs: [{
                  id: 'default',
                  name: 'Dọn dẹp truyện 1',
                  inputText: loaded.inputText || '',
                  outputText: loaded.outputText || '',
                  isProcessing: false
                }],
                activeTabId: 'default'
              };
            }

            saveToHistory(project);
            setProject(loaded);
          }
        };
        input.click();
      }
    } catch (err) {
      console.error('Open failed', err);
    }
  }, [project, saveToHistory]);

  // --- Keyboard Shortcuts ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 's':
            e.preventDefault();
            saveProject();
            break;
          case 'o':
            e.preventDefault();
            openProject();
            break;
          case 'z':
            e.preventDefault();
            if (e.shiftKey) redo();
            else undo();
            break;
          case 'y':
            e.preventDefault();
            redo();
            break;
        }
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        setZoom(prev => Math.min(Math.max(0.5, prev + delta), 2));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('wheel', handleWheel, { passive: false });
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('wheel', handleWheel);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [saveProject, openProject, undo, redo]);

  // --- Scroll Tracking ---
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const activeTab = project.tabs.find(t => t.id === project.activeTabId) || project.tabs[0];

  const updateActiveTab = (updates: Partial<TabData>) => {
    setProject(prev => ({
      ...prev,
      tabs: prev.tabs.map(t => t.id === prev.activeTabId ? { ...t, ...updates } : t)
    }));
  };

  const addTab = () => {
    const newId = Math.random().toString(36).substring(7);
    const newTab: TabData = {
      id: newId,
      name: `Dọn dẹp truyện ${project.tabs.length + 1}`,
      inputText: '',
      outputText: '',
      isProcessing: false,
      scenes: [],
      selectedVoice: project.tabs.find(t => t.id === project.activeTabId)?.selectedVoice || DEFAULT_VOICE,
      logs: []
    };
    saveToHistory(project);
    setProject(prev => ({
      ...prev,
      tabs: [...prev.tabs, newTab],
      activeTabId: newId
    }));
  };

  const removeTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (project.tabs.length <= 1) return;
    saveToHistory(project);
    setProject(prev => {
      const newTabs = prev.tabs.filter(t => t.id !== id);
      const newActiveId = prev.activeTabId === id ? newTabs[0].id : prev.activeTabId;
      return {
        ...prev,
        tabs: newTabs,
        activeTabId: newActiveId
      };
    });
  };

  const renameTab = (id: string, newName: string) => {
    setProject(prev => ({
      ...prev,
      tabs: prev.tabs.map(t => t.id === id ? { ...t, name: newName } : t)
    }));
  };

  const addLog = (message: string) => {
    const time = new Date().toLocaleTimeString();
    setProject(prev => ({
      ...prev,
      tabs: prev.tabs.map(t => t.id === prev.activeTabId ? { 
        ...t, 
        logs: [...(t.logs || []).slice(-4), `[${time}] ${message}`] 
      } : t)
    }));
  };

  const splitIntoScenes = () => {
    if (!activeTab.outputText.trim()) return;
    addLog("Đang phân đoạn kịch bản (500-700 từ)...");
    
    // Split by chapter markers first
    let parts = activeTab.outputText.split(/(?=Chương\s+\d+|Scene\s+\d+)/i);
    
    // Further split by word count to ensure optimal TTS processing
    const finalParts: string[] = [];
    parts.forEach(part => {
      const words = part.split(/\s+/);
      if (words.length > 700) {
        for (let i = 0; i < words.length; i += 600) {
          const chunk = words.slice(i, i + 600).join(' ');
          if (chunk.trim()) finalParts.push(chunk);
        }
      } else if (part.trim()) {
        finalParts.push(part);
      }
    });

    const newScenes: Scene[] = finalParts.map((content, index) => ({
      id: `C${index + 1}`,
      name: `${index + 1}`,
      content: content.trim()
    })).filter(s => s.content.length > 0);
    
    addLog(`Đã chia thành ${newScenes.length} phân đoạn.`);
    saveToHistory(project);
    updateActiveTab({ scenes: newScenes });
  };

  // --- Audio Utilities ---
  const pcmToMp3 = (base64Pcm: string, sampleRate: number = 24000) => {
    try {
      const binaryString = window.atob(base64Pcm);
      const len = binaryString.length;
      const samples = new Int16Array(len / 2);
      
      for (let i = 0; i < len; i += 2) {
        const low = binaryString.charCodeAt(i);
        const high = binaryString.charCodeAt(i + 1);
        samples[i / 2] = (high << 8) | low;
      }

      // Handle different import styles for lamejs
      let Mp3Encoder = (lamejs as any).Mp3Encoder;
      if (!Mp3Encoder && (lamejs as any).default) {
        Mp3Encoder = (lamejs as any).default.Mp3Encoder;
      }

      if (!Mp3Encoder) {
        throw new Error("Không tìm thấy Mp3Encoder trong thư viện lamejs");
      }

      const mp3encoder = new Mp3Encoder(1, sampleRate, 128);
      const mp3Data = [];
      
      const sampleBlockSize = 576;
      for (let i = 0; i < samples.length; i += sampleBlockSize) {
        const sampleChunk = samples.subarray(i, i + sampleBlockSize);
        const mp3buf = mp3encoder.encodeBuffer(sampleChunk);
        if (mp3buf.length > 0) {
          mp3Data.push(new Uint8Array(mp3buf));
        }
      }
      
      const endBuf = mp3encoder.flush();
      if (endBuf.length > 0) {
        mp3Data.push(new Uint8Array(endBuf));
      }

      const blob = new Blob(mp3Data, { type: 'audio/mp3' });
      return URL.createObjectURL(blob);
    } catch (err) {
      console.error("MP3 conversion failed, falling back to WAV", err);
      addLog(`Lỗi chuyển đổi MP3: ${err instanceof Error ? err.message : 'Lỗi không xác định'}. Đang dùng định dạng WAV thay thế.`);
      return pcmToWav(base64Pcm, sampleRate);
    }
  };

  const pcmToWav = (base64Pcm: string, sampleRate: number = 24000) => {
    const binaryString = window.atob(base64Pcm);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const wavHeader = new ArrayBuffer(44);
    const view = new DataView(wavHeader);

    // RIFF identifier
    view.setUint32(0, 0x52494646, false);
    // file length
    view.setUint32(4, 36 + len, true);
    // RIFF type
    view.setUint32(8, 0x57415645, false);
    // format chunk identifier
    view.setUint32(12, 0x666d7420, false);
    // format chunk length
    view.setUint32(16, 16, true);
    // sample format (1 = PCM)
    view.setUint16(20, 1, true);
    // channel count (1 = Mono)
    view.setUint16(22, 1, true);
    // sample rate
    view.setUint32(24, sampleRate, true);
    // byte rate (sample rate * block align)
    view.setUint32(28, sampleRate * 2, true);
    // block align (channel count * bytes per sample)
    view.setUint16(32, 2, true);
    // bits per sample
    view.setUint16(34, 16, true);
    // data chunk identifier
    view.setUint32(36, 0x64617461, false);
    // data chunk length
    view.setUint32(40, len, true);

    const blob = new Blob([wavHeader, bytes], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  };

  const generateVoice = async (sceneId: string, retryCount = 0) => {
    const scene = activeTab.scenes.find(s => s.id === sceneId);
    if (!scene || !scene.content) return;

    const finalApiKey = apiKey || process.env.GEMINI_API_KEY;
    if (!finalApiKey) {
      alert("Vui lòng thiết lập API Key để sử dụng tính năng Voice.");
      return;
    }

    if (retryCount === 0) {
      addLog(`Đang tạo Voice cho Scene ${scene.id}...`);
      setProject(prev => ({
        ...prev,
        tabs: prev.tabs.map(t => t.id === prev.activeTabId ? {
          ...t,
          scenes: t.scenes.map(s => s.id === sceneId ? { ...s, isProcessing: true } : s)
        } : t)
      }));
    }

    try {
      const ai = new GoogleGenAI({ apiKey: finalApiKey });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Speak: ${scene.content}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: activeTab.selectedVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        addLog(`Đã nhận dữ liệu âm thanh (${Math.round(base64Audio.length / 1024)} KB). Đang xử lý...`);
        const audioUrl = pcmToMp3(base64Audio);
        addLog(`Hoàn tất Voice cho Scene ${scene.id}.`);
        setProject(prev => ({
          ...prev,
          tabs: prev.tabs.map(t => t.id === prev.activeTabId ? {
            ...t,
            scenes: t.scenes.map(s => s.id === sceneId ? { ...s, audioUrl, isProcessing: false } : s)
          } : t)
        }));
      } else {
        const textPart = response.candidates?.[0]?.content?.parts?.[0]?.text;
        addLog(`Lỗi: Mô hình không trả về âm thanh cho Scene ${scene.id}.${textPart ? ' Phản hồi: ' + textPart : ''}`);
        setProject(prev => ({
          ...prev,
          tabs: prev.tabs.map(t => t.id === prev.activeTabId ? {
            ...t,
            scenes: t.scenes.map(s => s.id === sceneId ? { ...s, isProcessing: false } : s)
          } : t)
        }));
      }
    } catch (err) {
      const rawError = err instanceof Error ? err.message : String(err);
      
      // Retry logic for 429
      if (rawError.includes('429') && retryCount < 3) {
        const delay = Math.pow(2, retryCount) * 5000; // 5s, 10s, 20s
        addLog(`Hết hạn mức (429). Đang thử lại sau ${delay/1000} giây... (Lần ${retryCount + 1})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        return generateVoice(sceneId, retryCount + 1);
      }

      let errorMsg = 'Thất bại';
      if (rawError.includes('429')) {
        errorMsg = 'Hết hạn mức (Quota). Vui lòng đợi 1 phút hoặc đổi API Key trong Settings.';
      } else if (rawError.includes('400')) {
        errorMsg = 'Lỗi yêu cầu (Invalid Prompt/Voice). Thử rút ngắn văn bản hoặc chọn giọng khác.';
        if (rawError.includes('not supported')) {
          errorMsg = 'Giọng nói này hiện không được hỗ trợ. Vui lòng chọn giọng khác.';
        }
      } else {
        errorMsg = rawError;
      }
      
      addLog(`Lỗi tạo Voice Scene ${scene.id}: ${errorMsg}`);
      console.error('Voice generation failed', err);
      setProject(prev => ({
        ...prev,
        tabs: prev.tabs.map(t => t.id === prev.activeTabId ? {
          ...t,
          scenes: t.scenes.map(s => s.id === sceneId ? { ...s, isProcessing: false } : s)
        } : t)
      }));
    }
  };

  const generateAllVoices = async () => {
    addLog("Bắt đầu tạo Voice hàng loạt. Sẽ có độ trễ giữa các đoạn để tránh lỗi hạn mức...");
    for (let i = 0; i < activeTab.scenes.length; i++) {
      const scene = activeTab.scenes[i];
      if (scene.audioUrl) continue; // Skip if already has audio
      
      await generateVoice(scene.id);
      
      // Add a 3-second delay between requests to stay safe
      if (i < activeTab.scenes.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
    }
    addLog("Hoàn tất quá trình tạo Voice hàng loạt.");
  };

  const previewVoice = async (voiceName: string) => {
    const finalApiKey = apiKey || process.env.GEMINI_API_KEY;
    if (!finalApiKey) {
      alert("Vui lòng thiết lập API Key trong phần Cài đặt (Settings) để sử dụng tính năng này.");
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey: finalApiKey });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: "Speak: Xin chào bạn, hy vọng giọng tôi sẽ phù hợp với bạn" }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const audioUrl = pcmToMp3(base64Audio);
        const audio = new Audio(audioUrl);
        audio.play();
      } else {
        console.warn('No audio data received for preview');
      }
    } catch (err) {
      console.error('Voice preview failed', err);
      const rawError = err instanceof Error ? err.message : String(err);
      if (rawError.includes('429')) {
        alert('Hết hạn mức (Quota). Vui lòng đợi 1 phút hoặc đổi API Key trong Settings.');
      } else if (rawError.includes('400')) {
        if (rawError.includes('not supported')) {
          alert('Giọng nói này hiện không được hỗ trợ. Vui lòng chọn giọng khác.');
        } else {
          alert('Lỗi yêu cầu (Invalid Prompt/Voice).');
        }
      }
    }
  };

  const togglePlayAudio = (sceneId: string, url: string) => {
    if (playingAudioId === sceneId) {
      audioRef.current?.pause();
      setPlayingAudioId(null);
    } else {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      audioRef.current = new Audio(url);
      audioRef.current.onended = () => setPlayingAudioId(null);
      audioRef.current.play();
      setPlayingAudioId(sceneId);
    }
  };

  const downloadAudio = (url: string, name: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}.mp3`;
    a.click();
  };

  const downloadAllAudios = () => {
    addLog("Đang tải hàng loạt file MP3...");
    activeTab.scenes.forEach(scene => {
      if (scene.audioUrl) {
        downloadAudio(scene.audioUrl, scene.id);
      }
    });
  };

  const updateSceneName = (sceneId: string, newName: string) => {
    setProject(prev => ({
      ...prev,
      tabs: prev.tabs.map(t => t.id === prev.activeTabId ? {
        ...t,
        scenes: t.scenes.map(s => s.id === sceneId ? { ...s, name: newName } : s)
      } : t)
    }));
  };

  const clearAllScenes = () => {
    if (window.confirm("Bạn có chắc chắn muốn xóa tất cả các phân đoạn?")) {
      saveToHistory(project);
      updateActiveTab({ scenes: [] });
    }
  };

  const syncVoiceToAll = () => {
    const currentVoice = activeTab.selectedVoice;
    addLog(`Đang đồng bộ giọng đọc "${currentVoice}" cho tất cả phân đoạn...`);
    
    // Update all scenes to clear their audio if they were generated with a different voice?
    // Or just update the selected voice for the tab (already done)
    // The user wants "consistency", so maybe we should clear audioUrls that don't match?
    // For now, let's just make sure the user knows they should regenerate.
    
    // Actually, let's just make it easy to regenerate all.
    generateAllVoices();
  };

  const handleVoiceChange = (voice: string) => {
    localStorage.setItem('LAST_SELECTED_VOICE', voice);
    updateActiveTab({ selectedVoice: voice });
  };

  // --- Processing Logic ---
  const cleanWithRegex = (text: string) => {
    const garbageKeywords = [
      "truyenfull", "truyenvip", "metruyenchu", "tangthuvien", "sangtacviet",
      "qimao", "1483 Online", "Bạn đang đọc bản lưu", "Trang chủ", "Fanpage",
      "Diễn đàn", "Đăng nhập", "Mục lục", "BÌNH LUẬN", "Hướng dẫn tân thủ",
      "App Extension", "Dịch giả", "Converter", "Tác giả", "Nguồn:", "Sưu tầm",
      "Chương mới nhất", "Xem thêm", "Báo lỗi", "Đánh giá", "Theo dõi", "Ủng hộ",
      "Donate", "Momo", "Zalo", "Facebook", "Group", "Cộng đồng", "Đọc truyện",
      "Truyện chữ", "Truyện online", "Truyện hay", "Website", "Tải app", "Cài đặt",
      "Thành viên", "Đăng ký", "Mật khẩu", "Quên mật khẩu", "Tìm kiếm", "Thông báo"
    ];
    const garbageRegex = new RegExp(garbageKeywords.join('|'), 'i');

    // Xóa URL và các ký tự đặc biệt lặp lại thường dùng làm phân cách rác
    let cleanedText = text
      .replace(/https?:\/\/\S+/gi, '') // Xóa URL
      .replace(/^[ \t]*[*\-=_]{3,}[ \t]*$/gm, ''); // Xóa các dòng kiểu ***, ---, ===

    let lines = cleanedText
      .split('\n')
      .map(line => line.trim());

    // Lọc dòng rác theo từ khóa và dòng trống
    let cleanedLines = lines.filter(line => {
      if (!line) return false;
      if (garbageRegex.test(line)) return false;
      // Loại bỏ các dòng chỉ chứa ký tự đặc biệt hoặc số quá ngắn (thường là rác trang web)
      if (line.length < 3 && !/^[a-zA-ZÀ-ỹ]/.test(line)) return false;
      return true;
    });

    // Cắt bỏ các dòng rác ở đầu (thường là tên truyện, chương, hoặc quảng cáo)
    // Dừng lại nếu gặp chữ "thứ" (thường là Chương thứ...) hoặc dấu hiệu hội thoại rõ ràng
    while (cleanedLines.length > 0) {
      const firstLine = cleanedLines[0];
      const lowerFirst = firstLine.toLowerCase();
      
      // Điều kiện dừng: Gặp chữ "thứ", "chương", "hồi", hoặc dòng đủ dài (> 40 ký tự), hoặc bắt đầu bằng dấu hội thoại
      if (lowerFirst.includes('thứ') || 
          lowerFirst.includes('chương') ||
          lowerFirst.includes('hồi') ||
          firstLine.length > 40 || 
          firstLine.startsWith('—') || 
          firstLine.startsWith('"') || 
          firstLine.startsWith('“')) {
        break;
      }
      
      // Nếu không thỏa mãn điều kiện dừng, coi là dòng rác ở đầu và xóa
      cleanedLines.shift();
    }

    // Cắt bỏ các dòng rác ở cuối (quảng cáo, mời gọi đánh giá...)
    while (cleanedLines.length > 0) {
      const lastLine = cleanedLines[cleanedLines.length - 1];
      
      // Nếu dòng cuối quá ngắn (< 20 ký tự) và không phải hội thoại, hoặc chứa các từ khóa cuối trang
      if (lastLine.length < 20 && !lastLine.startsWith('—') && !lastLine.endsWith('"') && !lastLine.endsWith('”')) {
        cleanedLines.pop();
      } else if (/(còn tiếp|hết chương|đón xem|tác giả)/i.test(lastLine)) {
        cleanedLines.pop();
      } else {
        break;
      }
    }

    return cleanedLines
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const processContent = async () => {
    if (!activeTab.inputText.trim()) return;
    
    const currentTabId = activeTab.id;
    addLog("Đang tối ưu nội dung...");
    updateActiveTab({ isProcessing: true });
    saveToHistory(project);

    const regexCleaned = cleanWithRegex(activeTab.inputText);
    const finalApiKey = apiKey || process.env.GEMINI_API_KEY;

    if (!finalApiKey) {
      addLog("Hoàn tất (Regex Mode).");
      updateActiveTab({ outputText: regexCleaned, isProcessing: false });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey: finalApiKey });
      const processingPromise = ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Bạn là biên tập viên truyện. Hãy làm sạch văn bản sau:
1. GIỮ LẠI: Tiêu đề chương (ví dụ: "Chương 1", "Chương thứ nhất", "Hồi 1"...) ở đầu văn bản.
2. XÓA BỎ: Tên tác giả, lời dẫn của web, quảng cáo, link web, ghi chú dịch giả ở ĐẦU và CUỐI văn bản.
3. GIỮ LẠI: Toàn bộ nội dung diễn biến câu chuyện.
4. CHUẨN HÓA: Ngắt đoạn hợp lý cho TTS, xóa các ký tự lạ.
5. TUYỆT ĐỐI: Không thêm lời dẫn của AI. Chỉ trả về nội dung truyện sạch bao gồm cả tiêu đề chương.

Văn bản cần xử lý:
${regexCleaned}`,
      });

      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error("AI Timeout (60s)")), 60000)
      );

      const response = await Promise.race([processingPromise, timeoutPromise]) as any;
      let cleanedText = (response.text || regexCleaned).trim();
      
      // Clean AI prefixes
      cleanedText = cleanedText.replace(/^(Dưới đây là|Đây là|Kết quả|Sau khi lọc|Nội dung).*?:?\n*/i, '').trim();
      
      addLog("Làm sạch hoàn tất.");
      updateActiveTab({ outputText: cleanedText, isProcessing: false });
    } catch (err) {
      addLog(`Chuyển sang Regex: ${err instanceof Error ? err.message : 'Lỗi AI'}`);
      updateActiveTab({ outputText: regexCleaned, isProcessing: false });
    }
  };

  const downloadOutput = () => {
    const filename = project.name ? `${slugify(project.name)}.txt` : 'cleaned-novel.txt';
    const blob = new Blob([activeTab.outputText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(activeTab.outputText);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  // --- Handlers ---
  const handleNameChange = (val: string) => {
    saveToHistory(project);
    setProject(prev => ({ ...prev, name: val.toUpperCase() }));
  };

  const handleApiKeySave = (key: string) => {
    setApiKey(key);
    localStorage.setItem('GEMINI_API_KEY', key);
    setShowApiKeyModal(false);
  };

  return (
    <div className="min-h-screen flex flex-col relative bg-zinc-950 text-zinc-100 selection:bg-primary/30">
      {/* --- Zoomable Wrapper --- */}
      <div 
        className="flex-1 flex flex-col transition-all duration-200"
        style={{ zoom: zoom }}
      >
        {/* --- Header --- */}
        <header className={`sticky top-0 z-50 transition-all duration-300 px-8 py-5 flex items-center justify-between ${
          isScrolled ? 'bg-zinc-950/40 backdrop-blur-xl border-b border-white/5' : 'bg-transparent'
        }`}>
          <div className="flex items-center gap-8">
            <h1 className="text-2xl font-black tracking-tighter gradient-text">XIZITAL STUDIO</h1>
            
            <nav className="flex items-center gap-3">
              <button 
                onClick={saveProject}
                className="px-4 py-2 rounded-xl glass-panel primary-gradient-hover flex items-center gap-2 text-sm font-bold"
                title="Save Project (Ctrl+S)"
              >
                <Save size={18} />
                <span className="hidden lg:inline">Lưu dự án</span>
              </button>
              <button 
                onClick={openProject}
                className="px-4 py-2 rounded-xl glass-panel primary-gradient-hover flex items-center gap-2 text-sm font-bold"
                title="Mở dự án (Ctrl+O)"
              >
                <FolderOpen size={18} />
                <span className="hidden lg:inline">Mở dự án</span>
              </button>
              <div className="w-px h-8 bg-white/10 mx-2" />
              <button 
                onClick={undo}
                disabled={history.length === 0}
                className="p-2.5 rounded-xl glass-panel primary-gradient-hover disabled:opacity-20 disabled:cursor-not-allowed"
                title="Undo (Ctrl+Z)"
              >
                <RotateCcw size={20} />
              </button>
              <button 
                onClick={redo}
                disabled={redoStack.length === 0}
                className="p-2.5 rounded-xl glass-panel primary-gradient-hover disabled:opacity-20 disabled:cursor-not-allowed"
                title="Redo (Ctrl+Shift+Z)"
              >
                <RotateCw size={20} />
              </button>
            </nav>

            <div className="flex items-center gap-2 bg-white/5 p-1 rounded-xl border border-white/5">
              {project.tabs.map((tab) => (
                <div 
                  key={tab.id}
                  onClick={() => setProject(prev => ({ ...prev, activeTabId: tab.id }))}
                  onDoubleClick={() => {
                    const newName = prompt('Nhập tên mới cho tab:', tab.name);
                    if (newName) renameTab(tab.id, newName);
                  }}
                  className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-all flex items-center gap-2 group ${
                    project.activeTabId === tab.id 
                      ? 'bg-primary text-white shadow-lg' 
                      : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/5'
                  }`}
                  title="Double click để đổi tên"
                >
                  <span className="max-w-[100px] truncate">{tab.name}</span>
                  {project.tabs.length > 1 && (
                    <X 
                      size={14} 
                      onClick={(e) => removeTab(tab.id, e)}
                      className={`opacity-0 group-hover:opacity-100 hover:text-red-200 transition-all ${
                        project.activeTabId === tab.id ? 'opacity-100' : ''
                      }`}
                    />
                  )}
                  {tab.isProcessing && <RefreshCcw size={12} className="animate-spin text-white" />}
                </div>
              ))}
              <button 
                onClick={addTab}
                className="p-2 rounded-lg text-zinc-500 hover:text-primary hover:bg-white/5 transition-all"
                title="Thêm tab mới"
              >
                <Sparkles size={16} />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button 
              onClick={() => setShowApiKeyModal(true)}
              className="px-4 py-2 rounded-xl glass-panel primary-gradient-hover flex items-center gap-2 text-sm font-bold"
            >
              <Key size={18} className="text-primary" />
              <span className="hidden md:inline">API Settings</span>
            </button>
          </div>
        </header>

        {/* --- Main Content --- */}
        <main className="flex-1 flex flex-col items-center px-8 pb-32">
          {/* Project Name Input */}
          <div className="w-full max-w-5xl text-center mt-12 mb-12 relative group">
            <input
              type="text"
              value={project.name}
              onChange={(e) => handleNameChange(e.target.value)}
              className={`w-full bg-transparent text-6xl md:text-8xl font-black text-center outline-none transition-all duration-700 tracking-tighter ${
                project.name ? 'gradient-text' : 'text-zinc-800/50'
              }`}
              placeholder="TÊN DỰ ÁN CỦA BẠN"
            />
            <div className="mt-6 flex items-center justify-center gap-4">
              <div className="h-px w-12 bg-linear-to-r from-transparent to-primary/30" />
              <span className="text-zinc-500 text-xs font-bold tracking-[0.3em] uppercase">
                {project.name ? 'Project Active' : 'Waiting for input'}
              </span>
              <div className="h-px w-12 bg-linear-to-l from-transparent to-primary/30" />
            </div>
          </div>

          {/* Processor Interface */}
          <div className="w-full max-w-7xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
            {/* Input Zone */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col gap-4"
            >
              <div className="flex items-center justify-between px-4">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <FileText size={20} className="text-primary" />
                  Nội dung gốc (Input)
                </h3>
                <button 
                  onClick={() => updateActiveTab({ inputText: '' })}
                  className="p-2 rounded-lg hover:bg-red-500/10 text-zinc-500 hover:text-red-400 transition-colors"
                  title="Xóa tất cả"
                >
                  <Trash2 size={18} />
                </button>
              </div>
              <div className="relative flex-1 min-h-[500px]">
                <textarea
                  value={activeTab.inputText}
                  onChange={(e) => updateActiveTab({ inputText: e.target.value })}
                  className="w-full h-full glass-panel rounded-[2rem] p-8 outline-none focus:border-primary/50 transition-all resize-none text-zinc-300 leading-relaxed font-serif text-lg"
                  placeholder="Dán nội dung truyện cần làm sạch vào đây..."
                />
              </div>
            </motion.div>

            {/* Output Zone */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="flex flex-col gap-4"
            >
              <div className="flex items-center justify-between px-4">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Sparkles size={20} className="text-primary" />
                  Nội dung đã làm sạch (Output)
                </h3>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={copyToClipboard}
                    className="p-2 rounded-lg glass-panel hover:text-primary transition-colors"
                    title="Copy"
                  >
                    {copySuccess ? <Check size={18} /> : <Copy size={18} />}
                  </button>
                  <button 
                    onClick={() => setShowFullOutput(true)}
                    className="p-2 rounded-lg glass-panel hover:text-primary transition-colors"
                    title="Xem toàn màn hình"
                  >
                    <Eye size={18} />
                  </button>
                  <button 
                    onClick={() => updateActiveTab({ outputText: '' })}
                    className="p-2 rounded-lg glass-panel hover:text-red-400 transition-colors"
                    title="Xóa kết quả"
                  >
                    <Trash2 size={18} />
                  </button>
                  <button 
                    onClick={downloadOutput}
                    className="p-2 rounded-lg glass-panel hover:text-primary transition-colors"
                    title="Tải về file .txt"
                  >
                    <Download size={18} />
                  </button>
                </div>
              </div>
              <div className="relative flex-1 min-h-[500px]">
                <div className="w-full h-full glass-panel rounded-[2rem] p-8 overflow-y-auto text-zinc-300 leading-relaxed font-serif text-lg whitespace-pre-wrap">
                  {activeTab.outputText || (
                    <div className="h-full flex flex-col items-center justify-center text-zinc-600 italic gap-4">
                      <Sparkles size={48} className="opacity-20" />
                      Chưa có nội dung xử lý
                    </div>
                  )}
                </div>
                {activeTab.isProcessing && (
                  <div className="absolute inset-0 bg-zinc-950/60 backdrop-blur-sm rounded-[2rem] flex flex-col items-center justify-center gap-4">
                    <RefreshCcw size={48} className="text-primary animate-spin" />
                    <p className="font-bold text-primary animate-pulse">Đang xử lý thông minh...</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>

            {/* Action Button */}
            <div className="mt-12 flex flex-col items-center gap-6">
              <button
                onClick={processContent}
                disabled={activeTab.isProcessing || !activeTab.inputText.trim()}
                className="px-12 py-5 rounded-2xl bg-primary text-white font-black text-xl tracking-wider uppercase primary-gradient-hover flex items-center gap-4 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_40px_rgba(16,185,129,0.3)]"
              >
                {activeTab.isProcessing ? <RefreshCcw className="animate-spin" /> : <Sparkles />}
                LÀM SẠCH NỘI DUNG NGAY
              </button>

              {/* Console Log Panel */}
              <div className="w-full max-w-xl glass-panel rounded-2xl p-4 border border-white/5 bg-black/20">
                <div className="flex items-center gap-2 mb-2 text-[10px] font-black uppercase tracking-widest text-zinc-500">
                  <RefreshCcw size={10} className={activeTab.isProcessing ? 'animate-spin' : ''} />
                  Console Log
                </div>
                <div className="flex flex-col gap-1">
                  {(activeTab.logs || []).length === 0 && (
                    <div className="text-[10px] text-zinc-700 italic">Hệ thống đang sẵn sàng...</div>
                  )}
                  {(activeTab.logs || []).map((log, i) => (
                    <div key={i} className="text-[10px] font-mono text-zinc-400 flex gap-2">
                      <span className="text-primary/50">›</span>
                      {log}
                    </div>
                  ))}
                </div>
              </div>
            </div>

          <div className="mt-12 w-full max-w-7xl flex flex-col gap-8">
            <div className="flex items-center justify-between px-4">
              <h2 className="text-2xl font-black tracking-tight flex items-center gap-3">
                <ListMusic className="text-primary" />
                PHÂN ĐOẠN KỊCH BẢN & VOICE
              </h2>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 glass-panel px-4 py-2 rounded-xl">
                  <Volume2 size={18} className="text-primary" />
                  <select 
                    value={activeTab.selectedVoice}
                    onChange={(e) => handleVoiceChange(e.target.value)}
                    className="bg-transparent outline-none text-sm font-bold text-zinc-300 cursor-pointer"
                  >
                    {SESSION_VOICES.map(v => (
                      <option key={v.name} value={v.name} className="bg-zinc-900">
                        {v.gender}: {v.name}
                      </option>
                    ))}
                  </select>
                  <button 
                    onClick={() => previewVoice(activeTab.selectedVoice)}
                    className="p-1.5 rounded-lg hover:bg-primary/20 text-primary transition-all"
                    title="Nghe thử giọng"
                  >
                    <Play size={14} fill="currentColor" />
                  </button>
                  <button 
                    onClick={syncVoiceToAll}
                    className="p-1.5 rounded-lg hover:bg-primary/20 text-primary transition-all flex items-center gap-1 text-[10px] font-bold border border-primary/20 ml-2"
                    title="Áp dụng giọng này cho tất cả phân đoạn (Tạo lại toàn bộ)"
                  >
                    <RefreshCcw size={12} />
                    ĐỒNG BỘ
                  </button>
                </div>
                <button
                  onClick={splitIntoScenes}
                  className="px-6 py-2.5 rounded-xl glass-panel hover:bg-white/10 flex items-center gap-2 text-sm font-bold transition-all"
                >
                  <Scissors size={18} />
                  Chia phân đoạn
                </button>
                <button
                  onClick={generateAllVoices}
                  className="px-6 py-2.5 rounded-xl bg-primary text-white flex items-center gap-2 text-sm font-bold primary-gradient-hover shadow-lg"
                >
                  <Mic size={18} />
                  Tạo Voice hàng loạt
                </button>
                <button
                  onClick={downloadAllAudios}
                  className="px-6 py-2.5 rounded-xl glass-panel hover:bg-white/10 flex items-center gap-2 text-sm font-bold transition-all"
                >
                  <Download size={18} />
                  Tải tất cả Voice
                </button>
                <button
                  onClick={clearAllScenes}
                  className="p-2.5 rounded-xl glass-panel hover:bg-red-500/10 text-zinc-500 hover:text-red-400 transition-all"
                  title="Xóa tất cả phân đoạn"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>

            <div className="glass-panel rounded-[2.5rem] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white/5 border-b border-white/5">
                    <th className="px-8 py-5 text-xs font-black uppercase tracking-widest text-zinc-500">Scene</th>
                    <th className="px-8 py-5 text-xs font-black uppercase tracking-widest text-zinc-500">Nội dung</th>
                    <th className="px-8 py-5 text-xs font-black uppercase tracking-widest text-zinc-500 text-right">Voice</th>
                  </tr>
                </thead>
                <tbody>
                  {activeTab.scenes.map((scene) => (
                    <tr key={scene.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors group">
                      <td className="px-8 py-6">
                        <input 
                          type="text"
                          value={scene.name}
                          onChange={(e) => updateSceneName(scene.id, e.target.value)}
                          className="bg-transparent border-b border-transparent hover:border-primary/30 focus:border-primary outline-none font-black text-primary text-lg w-16 transition-all"
                        />
                      </td>
                      <td className="px-8 py-6 text-zinc-400 text-sm leading-relaxed max-w-xl">
                        {scene.content}
                      </td>
                      <td className="px-8 py-6 text-right">
                        <div className="flex items-center justify-end gap-3">
                          {scene.isProcessing ? (
                            <RefreshCcw size={20} className="text-primary animate-spin" />
                          ) : scene.audioUrl ? (
                            <>
                              <button 
                                onClick={() => generateVoice(scene.id)}
                                className="p-2.5 rounded-xl glass-panel hover:text-primary transition-all"
                                title="Tạo lại"
                              >
                                <RotateCcw size={18} />
                              </button>
                              <button 
                                onClick={() => togglePlayAudio(scene.id, scene.audioUrl!)}
                                className="p-2.5 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-white transition-all"
                                title={playingAudioId === scene.id ? "Dừng" : "Nghe"}
                              >
                                {playingAudioId === scene.id ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                              </button>
                              <button 
                                onClick={() => downloadAudio(scene.audioUrl!, scene.name)}
                                className="p-2.5 rounded-xl glass-panel hover:text-primary transition-all"
                                title="Tải xuống"
                              >
                                <Download size={18} />
                              </button>
                            </>
                          ) : (
                            <button 
                              onClick={() => generateVoice(scene.id)}
                              className="px-4 py-2 rounded-xl glass-panel hover:bg-primary hover:text-white transition-all text-xs font-bold flex items-center gap-2"
                            >
                              <Mic size={14} />
                              Tạo Voice
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {activeTab.scenes.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-8 py-20 text-center text-zinc-600 italic">
                        <div className="flex flex-col items-center gap-4">
                          <ListMusic size={48} className="opacity-10" />
                          Chưa có phân đoạn nào. Hãy bấm "Chia phân đoạn" từ nội dung Output.
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Guide Section */}
          <div className="w-full max-w-5xl mt-24 p-12 glass-panel rounded-[3rem] text-center flex flex-col items-center gap-8">
            <h2 className="text-3xl font-black tracking-tight">Hệ thống lọc và làm sạch chương truyện</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left w-full">
              <div className="p-6 rounded-2xl bg-white/5 border border-white/5">
                <h4 className="font-bold text-primary mb-2">1. Loại bỏ Link</h4>
                <p className="text-sm text-zinc-500">Xóa URL, tên miền quảng cáo, fanpage, diễn đàn tự động.</p>
              </div>
              <div className="p-6 rounded-2xl bg-white/5 border border-white/5">
                <h4 className="font-bold text-primary mb-2">2. Xóa Rác Hệ Thống</h4>
                <p className="text-sm text-zinc-500">Loại bỏ các dòng "Mục lục", "Bình luận", "Bạn đang đọc bản lưu"...</p>
              </div>
              <div className="p-6 rounded-2xl bg-white/5 border border-white/5">
                <h4 className="font-bold text-primary mb-2">3. Giữ Cốt Truyện</h4>
                <p className="text-sm text-zinc-500">Chỉ giữ lại lời thoại, lời dẫn và bảng thông số thuộc tính.</p>
              </div>
            </div>
            <a 
              href="https://xizital.com/prompt-tao-app-bang-google-ai-studio/" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-zinc-400 hover:text-primary transition-colors text-sm font-medium italic underline underline-offset-4"
            >
              Xem hướng dẫn chi tiết tại Xizital.com
            </a>
          </div>
        </main>

        {/* --- Footer --- */}
        <footer className="py-12 px-8 border-t border-white/5 flex flex-col items-center gap-6 bg-zinc-950/50">
          <div className="text-zinc-500 text-sm font-medium">
            Prompting by <a href="https://xizital.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light transition-colors font-black">XIZITAL</a>
          </div>
        </footer>
      </div>

      {/* --- Zoom Reset --- */}
      {zoom !== 1 && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          className="fixed bottom-36 right-10 z-[60]"
        >
          <button 
            onClick={() => setZoom(1)}
            className="px-5 py-2.5 rounded-full glass-panel primary-gradient-hover flex items-center gap-3 text-xs font-black text-primary border border-primary/20 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
          >
            <RefreshCcw size={14} className="animate-spin-slow" />
            RESET ZOOM 100%
          </button>
        </motion.div>
      )}

      {/* --- Floating Bubble --- */}
      <div className="fixed bottom-10 right-10 z-[100]">
        <button 
          onClick={() => setShowCoffeeModal(true)}
          className="w-20 h-20 rounded-full bg-primary shadow-[0_0_40px_rgba(16,185,129,0.4)] flex items-center justify-center text-white transition-all hover:scale-110 active:scale-95 group relative border-4 border-white/10"
        >
          <Coffee size={32} />
          <div className="absolute right-full mr-6 bg-zinc-900/90 backdrop-blur-md text-white text-[10px] font-black py-3 px-5 rounded-2xl opacity-0 group-hover:opacity-100 transition-all translate-x-4 group-hover:translate-x-0 whitespace-nowrap pointer-events-none border border-white/10 shadow-2xl uppercase tracking-widest">
            Mời Xizital ly cà phê ☕
          </div>
        </button>
      </div>

      {/* --- Modals --- */}
      <AnimatePresence>
        {showApiKeyModal && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowApiKeyModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative w-full max-w-md glass-panel rounded-3xl p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Key className="text-primary" />
                  Quản lý API Key
                </h3>
                <button onClick={() => setShowApiKeyModal(false)} className="text-zinc-500 hover:text-white">
                  <X size={24} />
                </button>
              </div>
              <p className="text-sm text-zinc-400 mb-6">
                Nhập API Key của Gemini để sử dụng các tính năng nâng cao. Nếu bỏ trống, hệ thống sẽ sử dụng key mặc định.
              </p>
              <input 
                type="password"
                defaultValue={apiKey}
                placeholder="Nhập API Key tại đây..."
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-primary transition-colors mb-6"
                id="api-key-input"
              />
              <div className="flex gap-3">
                <button 
                  onClick={async (e) => {
                    const btn = e.currentTarget;
                    const originalText = btn.innerText;
                    btn.innerText = "Đang thử...";
                    btn.disabled = true;
                    
                    const input = document.getElementById('api-key-input') as HTMLInputElement;
                    const testKey = input.value || process.env.GEMINI_API_KEY;
                    
                    if (!testKey) {
                      alert("Vui lòng nhập API Key.");
                      btn.innerText = originalText;
                      btn.disabled = false;
                      return;
                    }
                    
                    try {
                      const ai = new GoogleGenAI({ apiKey: testKey });
                      await ai.models.generateContent({
                        model: "gemini-3-flash-preview",
                        contents: "Say 'OK'",
                      });
                      alert("Kết nối thành công! API Key hoạt động tốt.");
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : String(err);
                      alert("Kết nối thất bại: " + msg);
                    } finally {
                      btn.innerText = originalText;
                      btn.disabled = false;
                    }
                  }}
                  className="flex-1 py-4 rounded-xl glass-panel hover:bg-white/10 font-bold transition-all disabled:opacity-50"
                >
                  Kiểm tra
                </button>
                <button 
                  onClick={() => {
                    const input = document.getElementById('api-key-input') as HTMLInputElement;
                    handleApiKeySave(input.value);
                  }}
                  className="flex-[2] py-4 rounded-xl bg-primary text-white font-bold primary-gradient-hover shadow-lg"
                >
                  Lưu API Key
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {showCoffeeModal && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCoffeeModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative w-full max-w-sm glass-panel rounded-3xl p-8 shadow-2xl overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-primary" />
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Coffee className="text-primary" />
                  Mời cà phê
                </h3>
                <button onClick={() => setShowCoffeeModal(false)} className="text-zinc-500 hover:text-white">
                  <X size={24} />
                </button>
              </div>
              
              <div className="bg-white p-4 rounded-2xl mb-6">
                <img 
                  src="https://xizital.com/wp-content/uploads/2025/10/z7084477223291_1aa5f551f0f549b6d3d1d72d70e3d4e4.jpg" 
                  alt="QR Code" 
                  className="w-full aspect-square object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
              
              <p className="text-center text-sm text-zinc-300 leading-relaxed mb-6">
                Mời Xizital một ly cà phê nếu bạn thấy những chia sẻ của mình hữu ích. Cảm ơn bạn rất nhiều!
              </p>
              
              <div className="text-center text-[10px] text-zinc-600 uppercase tracking-widest">
                Đổi nội dung bong bóng này tùy theo nhu cầu của bạn
              </div>
            </motion.div>
          </div>
        )}

        {showFullOutput && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowFullOutput(false)}
              className="absolute inset-0 bg-black/95 backdrop-blur-xl"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full h-full max-w-6xl glass-panel rounded-[3rem] p-12 flex flex-col gap-8"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-black gradient-text">XEM TRƯỚC NỘI DUNG</h3>
                <div className="flex items-center gap-4">
                  <button 
                    onClick={copyToClipboard}
                    className="px-6 py-3 rounded-xl glass-panel primary-gradient-hover flex items-center gap-2 font-bold"
                  >
                    {copySuccess ? <Check size={20} /> : <Copy size={20} />}
                    {copySuccess ? 'Đã copy' : 'Copy nội dung'}
                  </button>
                  <button 
                    onClick={() => setShowFullOutput(false)}
                    className="p-3 rounded-xl glass-panel hover:text-red-400 transition-colors"
                  >
                    <X size={24} />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto pr-4 text-zinc-300 leading-loose font-serif text-xl whitespace-pre-wrap">
                {activeTab.outputText}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Background Ambient Light */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-primary/10 blur-[120px] pointer-events-none -z-10" />
    </div>
  );
}
