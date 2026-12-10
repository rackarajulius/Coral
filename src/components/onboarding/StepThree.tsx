import type { FormData } from '../../data/onboarding/types';
import FieldLabel from './FieldLabel';
import ResumeUploader from './ResumeUploader';

const StepThree = ({ data, set, busy, onBusyChange }: {
  data: FormData;
  set: (d: Partial<FormData>) => void;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
}) => {
  return (
    <div className="space-y-7">
      <div className="space-y-3">
        <FieldLabel>Resume</FieldLabel>
        <ResumeUploader
          resume={data.resume}
          busy={busy}
          onBusyChange={onBusyChange}
          onChange={(r) => set(r ? { resume: r } : { resume: null, parsed: null })}
          onParsed={(p) =>
            set({
              parsed: p,
              fullName: data.fullName || p.name,
              headline: data.headline || p.headline,
              skills: p.skills,
            })
          }
        />
        <p className="text-[13px] text-gray-500">
          We'll extract your experience, education and skills from your resume — you can edit everything on your profile afterward.
        </p>
      </div>
    </div>
  );
};

export default StepThree;
