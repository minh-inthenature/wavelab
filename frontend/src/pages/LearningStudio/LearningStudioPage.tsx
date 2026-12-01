import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AudioWaveform,
  Calculator,
  GitCompare,
  Layers,
  Radio,
  Sigma,
  Sliders,
} from 'lucide-react';
import { ConvolutionWorkspace } from '../../features/convolution/ConvolutionWorkspace';
import { FourierWorkspace } from '../../features/fourier/FourierWorkspace';
import { LaplaceWorkspace } from '../../features/laplace/LaplaceWorkspace';
import { LTISystemWorkspace } from '../../features/lti-system/LTISystemWorkspace';
import { SamplingAliasingWorkspace } from '../../features/sampling/SamplingAliasingWorkspace';
import { SignalGeneratorWorkspace } from '../../features/signal-generator/SignalGeneratorWorkspace';
import { SignalOperationsWorkspace } from '../../features/signal-operations/SignalOperationsWorkspace';
import { ZTransformWorkspace } from '../../features/z-transform/ZTransformWorkspace';
import { fetchSettings } from '../../services/api';

type SubmoduleId =
  | 'signal-generator'
  | 'signal-operations'
  | 'fourier'
  | 'sampling'
  | 'laplace'
  | 'z-transform'
  | 'convolution'
  | 'lti-system';

interface SubmoduleSpec {
  id: SubmoduleId;
  label: string;
  icon: typeof AudioWaveform;
}

const SUBMODULES: SubmoduleSpec[] = [
  { id: 'signal-generator', label: 'Signal Generator', icon: AudioWaveform },
  { id: 'signal-operations', label: 'Signal Operations', icon: Sliders },
  { id: 'fourier', label: 'Fourier Transform', icon: Activity },
  { id: 'sampling', label: 'Sampling & Aliasing', icon: Radio },
  { id: 'laplace', label: 'Laplace Transform', icon: Calculator },
  { id: 'z-transform', label: 'Z-Transform', icon: Sigma },
  { id: 'convolution', label: 'Convolution Explorer', icon: GitCompare },
  { id: 'lti-system', label: 'LTI System Explorer', icon: Layers },
];

export function LearningStudioPage() {
  const { submodule } = useParams<{ submodule?: string }>();
  const navigate = useNavigate();

  const activeSpec =
    SUBMODULES.find((item) => item.id === submodule) ?? SUBMODULES[0];

  const [showGrid, setShowGrid] = useState(true);

  useEffect(() => {
    void fetchSettings()
      .then((prefs) => setShowGrid(prefs.show_plot_grid))
      .catch(() => {
        // Default grid remains true if settings endpoint is temporarily unavailable
      });
  }, []);

  return (
    <div className="space-y-5">
      {/* Submodule Navigation Rail */}
      <div className="rounded-md border border-[#1F1F24] bg-[#0E0E11] p-1.5">
        <div
          role="tablist"
          aria-label="Signal Learning Studio submodules"
          className="flex flex-wrap gap-1"
        >
          {SUBMODULES.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSpec.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => navigate(`/learning-studio/${item.id}`)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border border-[#2E2E36] bg-[#141418] text-[#F4F4F5]'
                    : 'border border-transparent text-[#A1A1AA] hover:bg-[#141418]/60 hover:text-[#F4F4F5]'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    isActive ? 'text-[#F59E0B]' : 'text-[#71717A]'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Submodule Workspace */}
      {activeSpec.id === 'signal-generator' && (
        <SignalGeneratorWorkspace showGrid={showGrid} />
      )}
      {activeSpec.id === 'signal-operations' && (
        <SignalOperationsWorkspace showGrid={showGrid} />
      )}
      {activeSpec.id === 'fourier' && <FourierWorkspace showGrid={showGrid} />}
      {activeSpec.id === 'sampling' && (
        <SamplingAliasingWorkspace showGrid={showGrid} />
      )}
      {activeSpec.id === 'laplace' && <LaplaceWorkspace showGrid={showGrid} />}
      {activeSpec.id === 'z-transform' && (
        <ZTransformWorkspace showGrid={showGrid} />
      )}
      {activeSpec.id === 'convolution' && (
        <ConvolutionWorkspace showGrid={showGrid} />
      )}
      {activeSpec.id === 'lti-system' && (
        <LTISystemWorkspace showGrid={showGrid} />
      )}
    </div>
  );
}
