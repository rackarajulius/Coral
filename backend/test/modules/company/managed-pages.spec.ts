import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppValidationPipe } from '../../../src/common/pipes/validation.pipe';
import { User } from '../../../src/common/types/user.types';
import { postersByPage } from '../../../src/company/company-page';
import { CreatePageDto } from '../../../src/employers/dto/managed-pages.dto';
import { ManagedPagesController } from '../../../src/employers/managed-pages.controller';
import { ManagedPagesService } from '../../../src/employers/managed-pages.service';

const actor = { id: 'user-1', firstName: 'Amina', lastName: 'Okello' } as User;
const input: CreatePageDto = {
  firstName: 'Amina', lastName: 'Okello', authorizedRepresentative: true,
  kind: 'COMPANY', companyName: 'Second', industry: 'Design', companyType: 'PARTNERSHIP',
  companySize: '2-10', pageSlug: 'second',
};
const company = {
  id: 'org', page: { id: 'page', companyName: 'First', visibility: 'public', _count: { followers: 3 } },
  pageManagement: null, deactivatedAt: null,
};

function setup() {
  const db = {
    $transaction: jest.fn((fn) => fn(db)),
    company: {
      findMany: jest.fn().mockResolvedValue([company]), findFirst: jest.fn().mockResolvedValue(company),
      create: jest.fn().mockResolvedValue({ id: 'second' }),
      update: jest.fn().mockResolvedValue({ ...company, id: 'second', pageManagement: { ownerId: actor.id } }),
    },
    companyMember: { findFirst: jest.fn().mockResolvedValue({ id: 'seat' }), create: jest.fn() },
    employerProfile: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'page-2' }) },
    companyPageManagement: { create: jest.fn() },
  };
  const storage = { uploadPublicFile: jest.fn() };
  const service = new ManagedPagesService(db as never, storage as never, { record: jest.fn() } as never);
  return { db, storage, service };
}

describe('Managed company pages', () => {
  it('lists only pages managed directly or through an active parent and returns the standard API envelope', async () => {
    const { db, service } = setup();
    const response = await new ManagedPagesController(service).list(actor);
    expect(response).toMatchObject({ success: true, data: [{ primary: true, companyId: 'org', followerCount: 3 }] });
    const where = db.company.findMany.mock.calls[0][0].where;
    expect(where.OR[0].OR).toContainEqual({ members: { some: {
      userId: actor.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] },
    } } });
    expect(where.OR[1].pageManagement.is.parent.is).toMatchObject({ ...where.OR[0], deactivatedAt: null });
  });

  it.each(['false', 'true', false, null, undefined])('requires explicit boolean authority (%p)', async (value) => {
    const pipe = new AppValidationPipe();
    await expect(pipe.transform({ ...input, authorizedRepresentative: value }, { metatype: CreatePageDto, type: 'body' }))
      .rejects.toThrow(BadRequestException);
  });

  it('does not allow a client to choose the owner, hiring user or verified domain', async () => {
    const pipe = new AppValidationPipe();
    const meta = { metatype: CreatePageDto, type: 'body' as const };
    await expect(pipe.transform(input, meta)).resolves.toMatchObject(input);
    for (const key of ['ownerId', 'userId', 'companyId', 'domain', 'verificationStatus']) {
      await expect(pipe.transform({ ...input, [key]: 'injected' }, meta)).rejects.toThrow(BadRequestException);
    }
  });

  it('creates an independent educational profile without a second hiring seat', async () => {
    const { db, service } = setup();
    await service.create(actor, { ...input, kind: 'EDUCATIONAL' });
    const data = db.employerProfile.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ companyType: 'EDUCATIONAL', companyId: 'second', showJobs: false, visibility: 'public' });
    expect(data.userId).toBeUndefined();
    expect(db.companyMember.create).not.toHaveBeenCalled();
    expect(db.companyPageManagement.create).toHaveBeenCalledWith({
      data: { companyId: 'second', ownerId: actor.id, parentCompanyId: null },
    });
  });

  it('keeps first-company onboarding and primary edits in the hiring workspace', async () => {
    const { db, service } = setup();
    db.companyMember.findFirst.mockResolvedValue(null);
    await expect(service.create(actor, input)).rejects.toThrow(ForbiddenException);
    await expect(service.edit(actor, 'org', input)).rejects.toThrow(ForbiddenException);
    expect(db.company.create).not.toHaveBeenCalled();
    expect(db.company.update).not.toHaveBeenCalled();
  });

  it('rejects duplicate addresses before inserting a company', async () => {
    const { db, service } = setup();
    db.employerProfile.findUnique.mockResolvedValue({ id: 'primary' });
    await expect(service.create(actor, input)).rejects.toThrow(/taken/);
    expect(db.company.create).not.toHaveBeenCalled();
  });

  it('does not keep a separate owner on a showcase or allow nested showcases', async () => {
    const { db, service } = setup();
    const dto = { ...input, kind: 'SHOWCASE' as const, parentCompanyId: 'org' };
    await service.create(actor, dto);
    expect(db.companyPageManagement.create).toHaveBeenCalledWith({
      data: { companyId: 'second', ownerId: null, parentCompanyId: 'org' },
    });
    db.company.findFirst.mockResolvedValue({ ...company, pageManagement: { parentCompanyId: 'other' } });
    await expect(service.create(actor, dto)).rejects.toThrow(BadRequestException);
    db.company.findFirst.mockResolvedValue({ ...company, page: { ...company.page, visibility: 'private' } });
    await expect(service.create(actor, dto)).rejects.toThrow(BadRequestException);
  });

  it('checks authorization before exposing details, writing or uploading', async () => {
    const { db, storage, service } = setup();
    db.company.findFirst.mockResolvedValue(null);
    await expect(service.edit(actor, 'other', input)).rejects.toThrow(NotFoundException);
    await expect(service.address(actor.id, 'other', 'other')).rejects.toThrow(NotFoundException);
    await expect(service.visibility(actor, 'other', { visibility: 'private' })).rejects.toThrow(NotFoundException);
    await expect(service.logo(actor, 'other', {} as Express.Multer.File)).rejects.toThrow(NotFoundException);
    await expect(service.create(actor, { ...input, kind: 'SHOWCASE', parentCompanyId: 'other' })).rejects.toThrow(NotFoundException);
    expect(db.company.update).not.toHaveBeenCalled();
    expect(storage.uploadPublicFile).not.toHaveBeenCalled();
  });

  it('never counts a page manager as a job poster', async () => {
    const db = {
      company: { findMany: async () => [{ id: 'primary', pageId: 'one' }, { id: 'second', pageId: 'two' }] },
      companyMember: { findMany: async () => [{ companyId: 'primary', userId: actor.id }] },
    };
    const posters = await postersByPage(db as never, [{ id: 'one', userId: actor.id }, { id: 'two', userId: null }]);
    expect(posters.get('one')).toEqual([actor.id]);
    expect(posters.get('two')).toEqual([]);
  });
});
