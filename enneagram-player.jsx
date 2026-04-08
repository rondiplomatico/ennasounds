import { useState, useEffect, useRef, useCallback } from "react";

// ─── Enneagram geometry ───
const CENTER = 200;
const RADIUS = 150;
const INNER_RADIUS = 130;
const NUM_POINTS = 9;

// Points positioned clockwise from top: 9,1,2,3,4,5,6,7,8
// But we index 0-8 mapping to numbers 1-9
const getPointPos = (enneaNum) => {
  // Enneagram number 9 is at top (270°), then 1,2,3... clockwise
  const idx = enneaNum === 9 ? 0 : enneaNum;
  const angle = (270 + idx * 40) * (Math.PI / 180);
  return {
    x: CENTER + RADIUS * Math.cos(angle),
    y: CENTER + RADIUS * Math.sin(angle),
  };
};

const getInnerPos = (enneaNum) => {
  const idx = enneaNum === 9 ? 0 : enneaNum;
  const angle = (270 + idx * 40) * (Math.PI / 180);
  return {
    x: CENTER + INNER_RADIUS * Math.cos(angle),
    y: CENTER + INNER_RADIUS * Math.sin(angle),
  };
};

// Enneagram inner lines
const TRIANGLE = [3, 6, 9]; // 3→6→9→3
const HEXAD = [1, 4, 2, 8, 5, 7]; // 1→4→2→8→5→7→1

// Colors inspired by chakra artwork - each number gets a unique hue
const POINT_COLORS = {
  1: "#e74c3c", // root red
  2: "#e67e22", // sacral orange  
  3: "#f1c40f", // solar plexus yellow
  4: "#2ecc71", // heart green
  5: "#1abc9c", // teal
  6: "#3498db", // throat blue
  7: "#8e44ad", // third eye indigo
  8: "#c0392b", // deep red
  9: "#9b59b6", // crown violet
};

const POINT_GLOWS = {
  1: "rgba(231,76,60,0.6)",
  2: "rgba(230,126,34,0.6)",
  3: "rgba(241,196,15,0.6)",
  4: "rgba(46,204,113,0.6)",
  5: "rgba(26,188,156,0.6)",
  6: "rgba(52,152,219,0.6)",
  7: "rgba(142,68,173,0.6)",
  8: "rgba(192,57,43,0.6)",
  9: "rgba(155,89,182,0.6)",
};

// Sound sets - demo uses generated tones
const SOUND_SETS = {
  "Harmonische Frequenzen": {
    id: "harmonic",
    description: "Reine Sinustöne in harmonischer Reihe",
    frequencies: [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25, 587.33],
  },
  "Solfeggio Frequenzen": {
    id: "solfeggio",
    description: "Alte Heilfrequenzen",
    frequencies: [174, 285, 396, 417, 528, 639, 741, 852, 963],
  },
  "Planetare Oktave": {
    id: "planetary",
    description: "Planetenfrequenzen nach Cousto",
    frequencies: [140.25, 144.72, 126.22, 141.27, 136.10, 147.85, 211.44, 172.06, 194.18],
  },
};

const CROSSFADE_DURATION = 2.0; // seconds

// ─── Audio Engine with crossfading ───
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.currentSource = null;
    this.currentGain = null;
    this.nextSource = null;
    this.nextGain = null;
    this.isPlaying = false;
    this.currentNum = null;
    this.oscillators = new Map();
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  createTone(frequency) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    // Rich tone: fundamental + harmonics
    osc.type = "sine";
    osc.frequency.value = frequency;
    
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    
    return { oscillator: osc, gain };
  }

  crossfadeTo(enneaNum, frequency) {
    this.init();
    
    if (this.currentNum === enneaNum) return;
    
    const now = this.ctx.currentTime;
    
    // Fade out current
    if (this.currentGain) {
      this.currentGain.gain.cancelScheduledValues(now);
      this.currentGain.gain.setValueAtTime(this.currentGain.gain.value, now);
      this.currentGain.gain.linearRampToValueAtTime(0, now + CROSSFADE_DURATION);
      
      const oldOsc = this.currentSource;
      const oldGain = this.currentGain;
      setTimeout(() => {
        try { oldOsc.stop(); } catch(e) {}
      }, CROSSFADE_DURATION * 1000 + 100);
    }
    
    // Create and fade in new
    const { oscillator, gain } = this.createTone(frequency);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.3, now + CROSSFADE_DURATION);
    
    this.currentSource = oscillator;
    this.currentGain = gain;
    this.currentNum = enneaNum;
    this.isPlaying = true;
  }

  stop() {
    if (this.currentGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.currentGain.gain.cancelScheduledValues(now);
      this.currentGain.gain.setValueAtTime(this.currentGain.gain.value, now);
      this.currentGain.gain.linearRampToValueAtTime(0, now + CROSSFADE_DURATION);
      
      const oldOsc = this.currentSource;
      setTimeout(() => {
        try { oldOsc.stop(); } catch(e) {}
      }, CROSSFADE_DURATION * 1000 + 100);
    }
    this.currentSource = null;
    this.currentGain = null;
    this.currentNum = null;
    this.isPlaying = false;
  }
}

// ─── SVG Enneagram Component ───
const EnneagramSVG = ({ activeNum, onSelect, hoveredNum, onHover }) => {
  const points = [];
  for (let i = 1; i <= 9; i++) {
    points.push({ num: i, ...getPointPos(i), inner: getInnerPos(i) });
  }

  const trianglePath = TRIANGLE.map((n, i) => {
    const p = getInnerPos(n);
    return `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`;
  }).join(" ") + " Z";

  const hexadPath = HEXAD.map((n, i) => {
    const p = getInnerPos(n);
    return `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`;
  }).join(" ") + " Z";

  return (
    <svg viewBox="0 0 400 400" style={{ width: "100%", maxWidth: 500, height: "auto" }}>
      <defs>
        {/* Glow filters for each point */}
        {[1,2,3,4,5,6,7,8,9].map(n => (
          <filter key={`glow-${n}`} id={`glow-${n}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feFlood floodColor={POINT_COLORS[n]} floodOpacity="0.8" result="color" />
            <feComposite in="color" in2="blur" operator="in" result="shadow" />
            <feMerge>
              <feMergeNode in="shadow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        ))}
        <filter id="glow-circle" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feFlood floodColor="rgba(155,89,182,0.3)" result="color" />
          <feComposite in="color" in2="blur" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id="bgGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(30,20,50,0.4)" />
          <stop offset="100%" stopColor="rgba(10,5,20,0)" />
        </radialGradient>
      </defs>

      {/* Background glow */}
      <circle cx={CENTER} cy={CENTER} r={RADIUS + 30} fill="url(#bgGrad)" />

      {/* Main circle */}
      <circle
        cx={CENTER} cy={CENTER} r={RADIUS}
        fill="none"
        stroke="rgba(155,89,182,0.35)"
        strokeWidth="2"
        filter="url(#glow-circle)"
      />

      {/* Inner connecting lines - Triangle */}
      <path
        d={trianglePath}
        fill="none"
        stroke="rgba(241,196,15,0.2)"
        strokeWidth="1.5"
        strokeDasharray="4 3"
      />

      {/* Inner connecting lines - Hexad */}
      <path
        d={hexadPath}
        fill="none"
        stroke="rgba(52,152,219,0.15)"
        strokeWidth="1.5"
      />

      {/* Interactive points */}
      {points.map(({ num, x, y }) => {
        const isActive = activeNum === num;
        const isHovered = hoveredNum === num;
        const color = POINT_COLORS[num];
        
        return (
          <g
            key={num}
            onClick={() => onSelect(num)}
            onMouseEnter={() => onHover(num)}
            onMouseLeave={() => onHover(null)}
            style={{ cursor: "pointer" }}
          >
            {/* Hit area */}
            <circle cx={x} cy={y} r={24} fill="transparent" />
            
            {/* Active pulse ring */}
            {isActive && (
              <circle
                cx={x} cy={y} r={22}
                fill="none"
                stroke={color}
                strokeWidth="1.5"
                opacity="0.4"
              >
                <animate
                  attributeName="r"
                  values="18;26;18"
                  dur="2.5s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  values="0.5;0.1;0.5"
                  dur="2.5s"
                  repeatCount="indefinite"
                />
              </circle>
            )}
            
            {/* Outer ring */}
            <circle
              cx={x} cy={y}
              r={isActive ? 20 : isHovered ? 19 : 17}
              fill={isActive ? `${color}22` : "rgba(15,10,30,0.7)"}
              stroke={color}
              strokeWidth={isActive ? 2.5 : isHovered ? 2 : 1.2}
              filter={isActive ? `url(#glow-${num})` : "none"}
              style={{ transition: "all 0.3s ease" }}
            />
            
            {/* Number */}
            <text
              x={x} y={y}
              textAnchor="middle"
              dominantBaseline="central"
              fill={isActive ? "#fff" : isHovered ? color : "rgba(200,190,220,0.85)"}
              fontSize={isActive ? "16" : "14"}
              fontFamily="'Cormorant Garamond', Georgia, serif"
              fontWeight={isActive ? "700" : "500"}
              style={{ transition: "all 0.3s ease", pointerEvents: "none" }}
            >
              {num}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

// ─── Main App ───
export default function EnneagramPlayer() {
  const [activeNum, setActiveNum] = useState(null);
  const [hoveredNum, setHoveredNum] = useState(null);
  const [currentSet, setCurrentSet] = useState("Solfeggio Frequenzen");
  const [menuOpen, setMenuOpen] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    audioRef.current = new AudioEngine();
    return () => {
      if (audioRef.current) audioRef.current.stop();
    };
  }, []);

  const handleSelect = useCallback((num) => {
    if (activeNum === num) {
      audioRef.current.stop();
      setActiveNum(null);
    } else {
      const freqs = SOUND_SETS[currentSet].frequencies;
      audioRef.current.crossfadeTo(num, freqs[num - 1]);
      setActiveNum(num);
    }
  }, [activeNum, currentSet]);

  const handleSetChange = (setName) => {
    setCurrentSet(setName);
    setMenuOpen(false);
    if (activeNum) {
      const freqs = SOUND_SETS[setName].frequencies;
      audioRef.current.crossfadeTo(activeNum, freqs[activeNum - 1]);
    }
  };

  const activeColor = activeNum ? POINT_COLORS[activeNum] : "rgba(155,89,182,0.5)";

  return (
    <div style={{
      minHeight: "100vh",
      background: "radial-gradient(ellipse at 50% 40%, #1a1028 0%, #0d0815 50%, #060410 100%)",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "'Cormorant Garamond', Georgia, serif",
      color: "#d4c8e8",
      padding: "20px",
      position: "relative",
      overflow: "hidden",
    }}>
      {/* Subtle background particles */}
      <div style={{
        position: "absolute",
        inset: 0,
        background: `
          radial-gradient(1px 1px at 20% 30%, rgba(155,89,182,0.3) 0%, transparent 100%),
          radial-gradient(1px 1px at 70% 60%, rgba(52,152,219,0.2) 0%, transparent 100%),
          radial-gradient(1px 1px at 40% 80%, rgba(241,196,15,0.15) 0%, transparent 100%),
          radial-gradient(1px 1px at 80% 20%, rgba(46,204,113,0.2) 0%, transparent 100%)
        `,
        pointerEvents: "none",
      }} />

      {/* Title */}
      <h1 style={{
        fontSize: "1.6rem",
        fontWeight: 300,
        letterSpacing: "0.3em",
        textTransform: "uppercase",
        color: "rgba(200,185,230,0.7)",
        marginBottom: 4,
        textAlign: "center",
      }}>
        Enneagramm
      </h1>
      <p style={{
        fontSize: "0.85rem",
        color: "rgba(160,145,190,0.5)",
        letterSpacing: "0.15em",
        marginBottom: 28,
        fontWeight: 300,
      }}>
        Klangmeditation
      </p>

      {/* Enneagram */}
      <div style={{
        position: "relative",
        width: "min(85vw, 460px)",
        margin: "0 auto",
      }}>
        <EnneagramSVG
          activeNum={activeNum}
          onSelect={handleSelect}
          hoveredNum={hoveredNum}
          onHover={setHoveredNum}
        />
      </div>

      {/* Status display */}
      <div style={{
        marginTop: 16,
        textAlign: "center",
        minHeight: 50,
      }}>
        {activeNum ? (
          <>
            <div style={{
              fontSize: "0.8rem",
              color: "rgba(160,145,190,0.5)",
              letterSpacing: "0.1em",
              marginBottom: 4,
            }}>
              Aktiv
            </div>
            <div style={{
              fontSize: "1.4rem",
              color: activeColor,
              fontWeight: 600,
              transition: "color 0.5s ease",
            }}>
              Punkt {activeNum}
              <span style={{
                fontSize: "0.75rem",
                marginLeft: 10,
                color: "rgba(160,145,190,0.4)",
                fontWeight: 300,
              }}>
                {SOUND_SETS[currentSet].frequencies[activeNum - 1]} Hz
              </span>
            </div>
          </>
        ) : (
          <div style={{
            fontSize: "0.85rem",
            color: "rgba(160,145,190,0.35)",
            fontStyle: "italic",
          }}>
            Wähle einen Punkt zum Abspielen
          </div>
        )}
      </div>

      {/* Sound set selector */}
      <div style={{ position: "relative", marginTop: 24 }}>
        <button
          onClick={() => setMenuOpen(!menuOpen)}
          style={{
            background: "rgba(30,20,50,0.6)",
            border: "1px solid rgba(155,89,182,0.25)",
            borderRadius: 8,
            color: "rgba(200,185,230,0.7)",
            padding: "8px 20px",
            fontSize: "0.8rem",
            fontFamily: "'Cormorant Garamond', Georgia, serif",
            letterSpacing: "0.08em",
            cursor: "pointer",
            transition: "all 0.2s ease",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span style={{ fontSize: "0.65rem", opacity: 0.5 }}>Set:</span>
          {currentSet}
          <span style={{
            fontSize: "0.6rem",
            transform: menuOpen ? "rotate(180deg)" : "rotate(0)",
            transition: "transform 0.2s",
          }}>▼</span>
        </button>

        {menuOpen && (
          <div style={{
            position: "absolute",
            bottom: "calc(100% + 6px)",
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(20,12,35,0.95)",
            border: "1px solid rgba(155,89,182,0.3)",
            borderRadius: 10,
            padding: 6,
            minWidth: 240,
            backdropFilter: "blur(10px)",
            zIndex: 10,
          }}>
            {Object.entries(SOUND_SETS).map(([name, set]) => (
              <button
                key={name}
                onClick={() => handleSetChange(name)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  background: name === currentSet ? "rgba(155,89,182,0.15)" : "transparent",
                  border: "none",
                  borderRadius: 6,
                  padding: "10px 14px",
                  color: name === currentSet ? "#c8b9e6" : "rgba(180,165,210,0.6)",
                  fontSize: "0.8rem",
                  fontFamily: "'Cormorant Garamond', Georgia, serif",
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                <div style={{ fontWeight: 600 }}>{name}</div>
                <div style={{ fontSize: "0.7rem", opacity: 0.5, marginTop: 2 }}>
                  {set.description}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer hint */}
      <div style={{
        position: "fixed",
        bottom: 12,
        left: 0,
        right: 0,
        textAlign: "center",
        fontSize: "0.6rem",
        color: "rgba(120,105,150,0.3)",
        letterSpacing: "0.1em",
      }}>
        Demo · Töne werden per Web Audio API generiert · Für Sounddateien: MP3/WAV einbinden
      </div>
    </div>
  );
}
