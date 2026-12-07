import React, { useState } from 'react';
import { Calculator, Delete, Check } from 'lucide-react';
import { synth } from '../../services/WebAudioSynth';
import { Haptics } from '../../services/HapticFeedback';

interface MathChallengeViewProps {
  totalQuestions?: number;
  onComplete: () => void;
}

interface Question {
  text: string;
  answer: number;
}

type OpType = 'add' | 'subtract' | 'multiply' | 'divide';

const GENERATE_QUESTIONS = (count: number = 2): Question[] => {
  const ops: OpType[] = ['add', 'subtract', 'multiply', 'divide'];
  const list: Question[] = [];
  const usedOps = new Set<OpType>();

  for (let i = 0; i < count; i++) {
    const available = ops.filter((o) => !usedOps.has(o));
    const pool = available.length > 0 ? available : ops;
    const op = pool[Math.floor(Math.random() * pool.length)] as OpType;
    usedOps.add(op);

    let text = '';
    let answer = 0;

    if (op === 'add') {
      const a = Math.floor(Math.random() * 900) + 100;
      const b = Math.floor(Math.random() * 900) + 100;
      text = `${a} + ${b}`;
      answer = a + b;
    } else if (op === 'subtract') {
      const b = Math.floor(Math.random() * 200) + 50;
      const a = b + Math.floor(Math.random() * 700) + 100;
      text = `${a} − ${b}`;
      answer = a - b;
    } else if (op === 'multiply') {
      const a = Math.floor(Math.random() * 15) + 11;
      const b = Math.floor(Math.random() * 11) + 5;
      text = `${a} × ${b}`;
      answer = a * b;
    } else {
      const divisor = Math.floor(Math.random() * 15) + 5;
      const quotient = Math.floor(Math.random() * 25) + 10;
      const dividend = divisor * quotient;
      text = `${dividend} ÷ ${divisor}`;
      answer = quotient;
    }

    list.push({ text, answer });
  }
  return list;
};

export const MathChallengeView: React.FC<MathChallengeViewProps> = ({
  totalQuestions = 2,
  onComplete,
}) => {
  const [questions] = useState<Question[]>(() => GENERATE_QUESTIONS(totalQuestions));
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [currentInput, setCurrentInput] = useState<string>('');
  const [hasError, setHasError] = useState<boolean>(false);

  const currentQ = questions[currentIndex];

  const handleDigit = (digit: string) => {
    Haptics.tick();
    if (currentInput.length < 5) {
      setCurrentInput((prev) => prev + digit);
      setHasError(false);
    }
  };

  const handleBackspace = () => {
    Haptics.light();
    setCurrentInput((prev) => prev.slice(0, -1));
    setHasError(false);
  };

  const handleSubmit = () => {
    const num = parseInt(currentInput, 10);
    if (isNaN(num)) return;

    if (num === currentQ.answer) {
      synth.playRepChirp();
      Haptics.success();
      setCurrentInput('');
      setHasError(false);

      if (currentIndex + 1 >= questions.length) {
        onComplete();
      } else {
        setCurrentIndex((prev) => prev + 1);
      }
    } else {
      // Wrong answer
      Haptics.error();
      setHasError(true);
      setCurrentInput('');
    }
  };

  return (
    <div className="w-full flex flex-col items-center select-none text-center gap-gutter-xl animate-fade-in">
      <div className="flex flex-col items-center gap-gutter-sm">
        <div className="inline-flex items-center gap-gutter-xs font-label text-label-md text-m3-primary-text">
          <Calculator className="w-4 h-4" aria-hidden="true" />
          <span>Math puzzle</span>
        </div>
        <h2 className="font-headline text-headline-md text-m3-text">
          Solve to silence alarm
        </h2>
      </div>

      {/* Progress Indicators */}
      <div className="flex items-center gap-gutter-sm">
        {questions.map((_, idx) => (
          <span
            key={idx}
            className={`w-12 h-2 rounded-full transition-all duration-300 ${
              idx < currentIndex
                ? 'bg-m3-secondary'
                : idx === currentIndex
                ? 'bg-m3-primary-btn animate-pulse'
                : 'bg-m3-card'
            }`}
          />
        ))}
      </div>

      {/* Question Equation Display */}
      <div className="w-full max-w-xs rounded-xl bg-m3-card p-gutter-xl text-center">
        <div className="font-display text-display-lg-mobile text-m3-text tabular-nums mb-gutter-md">
          {currentQ.text} = ?
        </div>
        <div
          className={`h-12 font-display text-headline-md border-b-2 flex items-center justify-center tabular-nums transition-colors ${
            hasError
              ? 'border-m3-error text-m3-error'
              : 'border-m3-primary-btn text-m3-text'
          }`}
        >
          {currentInput || (
            <span className="font-body text-body-md text-m3-subtext opacity-60">
              Enter answer
            </span>
          )}
        </div>
        {hasError && (
          <span className="font-label text-label-md text-m3-error block mt-gutter-sm animate-shake">
            Incorrect answer. Try again.
          </span>
        )}
      </div>

      {/* Numeric Keypad */}
      <div className="w-full max-w-xs grid grid-cols-3 gap-gutter-sm">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => handleDigit(digit)}
            className="h-14 rounded-lg bg-m3-card font-display text-title-lg text-m3-text tabular-nums transition-colors duration-state-change hover:bg-m3-surface active:scale-95 flex items-center justify-center"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          onClick={handleBackspace}
          className="h-14 rounded-lg bg-m3-card flex items-center justify-center text-m3-subtext transition-colors duration-state-change hover:bg-m3-surface active:scale-95"
          aria-label="Backspace"
        >
          <Delete className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => handleDigit('0')}
          className="h-14 rounded-lg bg-m3-card font-display text-title-lg text-m3-text tabular-nums transition-colors duration-state-change hover:bg-m3-surface active:scale-95 flex items-center justify-center"
        >
          0
        </button>

        <button
          type="button"
          onClick={handleSubmit}
          className="h-14 rounded-lg bg-m3-primary-btn text-m3-on-primary-btn flex items-center justify-center transition-colors duration-state-change hover:bg-m3-primary-btn-hover active:scale-95"
          aria-label="Submit Answer"
        >
          <Check className="w-6 h-6" strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
};
