import { Prisma } from '@prisma/client';
import { JobSeekersService } from '../../../src/job-seekers/job-seekers.service';
import { RESUME_BUCKET } from '../../../src/storage/storage.service';

const userId = 'new-seeker';
const file = { originalname: 'First resume.txt', mimetype: 'text/plain', buffer: Buffer.from('A sample resume') } as Express.Multer.File;
const parsed = { skills: ['Design'], experiences: [{ title: 'Designer', company: 'Example Studio', period: '2020 - 2024' }] };

function setup() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ role: 'JOB_SEEKER' }]),
    jobSeekerProfile: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) };
  const ai = { parseResume: jest.fn().mockResolvedValue(parsed) };
  const storage = {
    uploadPrivateFile: jest.fn().mockResolvedValue(undefined),
    deletePublicFile: jest.fn().mockResolvedValue(undefined),
  };
  type Dependencies = ConstructorParameters<typeof JobSeekersService>;
  const service = new JobSeekersService(
    prisma as unknown as Dependencies[0], ai as unknown as Dependencies[1], storage as unknown as Dependencies[2],
    {} as Dependencies[3], {} as Dependencies[4], {} as Dependencies[5],
  );
  return { service, tx, ai, storage };
}

describe('saving an uploaded resume during onboarding', () => {
  it('attaches the file and extraction on the very first upload', async () => {
    const { service, tx, storage } = setup();
    await expect(service.parseResume(file, userId)).resolves.toEqual(parsed);
    const [path] = storage.uploadPrivateFile.mock.calls[0];
    const metadata = {
      resumePath: path, resumeFileName: file.originalname, resumeUploadedAt: expect.any(Date),
      parsedResume: expect.objectContaining({ fileName: file.originalname, skills: ['Design'], roles: ['Designer · Example Studio'] }),
    };
    expect(tx.jobSeekerProfile.upsert).toHaveBeenCalledWith({
      where: { userId }, create: expect.objectContaining({ userId, ...metadata }), update: metadata,
    });
  });

  it('still attaches the file and clears any previous summary if extraction is unavailable', async () => {
    const { service, tx, ai } = setup();
    ai.parseResume.mockRejectedValue(new Error('Reader unavailable'));
    await expect(service.parseResume(file, userId)).rejects.toThrow('Your resume was saved');
    expect(tx.jobSeekerProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ resumeFileName: file.originalname, parsedResume: Prisma.DbNull }),
      update: expect.objectContaining({ resumeFileName: file.originalname, parsedResume: Prisma.DbNull }),
    }));
  });

  it('reports a failed attachment and cleans up only the new file', async () => {
    const { service, tx, storage } = setup();
    tx.jobSeekerProfile.findUnique.mockResolvedValue({ resumePath: 'previous-resume' });
    tx.jobSeekerProfile.upsert.mockRejectedValue(new Error('Database unavailable'));
    await expect(service.parseResume(file, userId)).rejects.toThrow('could not be saved');
    expect(storage.deletePublicFile.mock.calls).toEqual([[storage.uploadPrivateFile.mock.calls[0][0], RESUME_BUCKET]]);
  });
});
