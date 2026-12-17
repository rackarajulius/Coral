import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { User } from '../common/types/user.types';
import { personName } from '../common/person-name';
import { CompanyAuditService } from '../company/company-audit.service';
import { checkSlug, looksLikeId, slugFromName } from '../company/page-slug';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CreatePageDto, PageDetailsDto, PageKind, PageVisibilityDto } from './dto/managed-pages.dto';

type DB = Prisma.TransactionClient;

const pageSelect = {
  id: true, deactivatedAt: true,
  pageManagement: { select: { parentCompanyId: true, parent: { select: { name: true } } } },
  page: { select: {
    id: true, slug: true, companyName: true, companyLogo: true, companyWebsite: true,
    companySize: true, companyType: true, companyDescription: true, industry: true,
    headquarters: true, tagline: true, visibility: true, _count: { select: { followers: true } },
  } },
} satisfies Prisma.CompanySelect;

function asPage(company: Prisma.CompanyGetPayload<{ select: typeof pageSelect }>) {
  if (!company.page) throw new NotFoundException('Page unavailable.');
  const { _count, ...profile } = company.page;
  const parentCompanyId = company.pageManagement?.parentCompanyId ?? null;
  const kind: PageKind = parentCompanyId ? 'SHOWCASE' : profile.companyType === 'EDUCATIONAL' ? 'EDUCATIONAL' : 'COMPANY';
  return {
    companyId: company.id, primary: !company.pageManagement, kind, parentCompanyId,
    parentName: company.pageManagement?.parent?.name ?? null, deactivated: !!company.deactivatedAt,
    followerCount: _count.followers, profile,
  };
}

// An additional page does not create a hiring seat. A showcase inherits the
// current parent's permissions, including revocations, on every request.
function permissions(userId: string): Prisma.CompanyWhereInput {
  const direct: Prisma.CompanyWhereInput = { OR: [
    { members: { some: { userId, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } } } },
    { pageManagement: { is: { ownerId: userId } } },
  ] };
  return {
    pageId: { not: null },
    OR: [direct, { pageManagement: { is: { parent: { is: { ...direct, deactivatedAt: null } } } } }],
  };
}

@Injectable()
export class ManagedPagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: CompanyAuditService,
  ) {}

  async list(userId: string) {
    const companies = await this.prisma.company.findMany({
      where: permissions(userId), select: pageSelect, orderBy: { createdAt: 'asc' },
    });
    return companies.map(asPage);
  }

  private async requirePage(db: DB, userId: string, id: string, editing = false) {
    const company = await db.company.findFirst({
      where: { ...permissions(userId), id, deactivatedAt: null }, select: pageSelect,
    });
    if (!company) throw new NotFoundException('Page unavailable.');
    if (editing && !company.pageManagement) throw new ForbiddenException('Use your hiring workspace to edit this page.');
    return asPage(company);
  }

  async address(userId: string, slug: string, companyId?: string) {
    if (typeof slug !== 'string' || (companyId && typeof companyId !== 'string')) {
      throw new BadRequestException('Invalid address.');
    }
    const page = companyId ? await this.requirePage(this.prisma, userId, companyId, true) : null;
    return checkSlug(this.prisma, slug, page?.profile.id);
  }

  private async details(db: DB, dto: PageDetailsDto, kind: PageKind, current?: { id: string; slug: string | null }) {
    if (dto.companyName.trim().length < 2 || !dto.industry.trim()) {
      throw new BadRequestException('Enter a page name and industry.');
    }
    if (kind !== 'SHOWCASE' && !dto.companySize) throw new BadRequestException('Choose an organization size.');
    if (kind === 'COMPANY' && (!dto.companyType || dto.companyType === 'EDUCATIONAL')) {
      throw new BadRequestException('Choose a company type.');
    }
    const companyName = dto.companyName.trim();
    let slug = current?.slug ?? null;
    if (dto.pageSlug?.trim()) {
      const checked = await checkSlug(db, dto.pageSlug, current?.id);
      if (!checked.available || looksLikeId(checked.slug)) throw new BadRequestException(checked.reason || 'Choose another address.');
      slug = checked.slug;
    } else if (!current) {
      slug = await slugFromName(db, companyName);
      if (slug && looksLikeId(slug)) slug = null;
    }
    return {
      slug, companyName, industry: dto.industry.trim(),
      companySize: kind === 'SHOWCASE' ? null : dto.companySize,
      companyType: kind === 'EDUCATIONAL' ? 'EDUCATIONAL' : kind === 'SHOWCASE' ? null : dto.companyType,
      headquarters: dto.headquarters?.trim() || null, companyWebsite: dto.companyWebsite || null,
      tagline: dto.tagline?.trim() || null, companyDescription: dto.companyDescription?.trim() || null,
    };
  }

  private async save<T>(write: (db: DB) => Promise<T>) {
    try {
      return await this.prisma.$transaction(write, { timeout: 15000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('That address is taken. Choose another address.');
      }
      throw error;
    }
  }

  async create(user: User, dto: CreatePageDto) {
    if (!dto.firstName.trim() || !dto.lastName.trim() || dto.authorizedRepresentative !== true) {
      throw new BadRequestException('Enter your name and confirm your authority to create this page.');
    }
    const page = await this.save(async (db) => {
      const showcase = dto.kind === 'SHOWCASE';
      if (showcase) {
        if (!dto.parentCompanyId) throw new BadRequestException('Select a parent page.');
        const parent = await this.requirePage(db, user.id, dto.parentCompanyId);
        if (parent.kind === 'SHOWCASE' || parent.profile.visibility !== 'public') {
          throw new BadRequestException('Select a public company or institution you manage.');
        }
      } else {
        if (dto.parentCompanyId) throw new BadRequestException('Only a showcase can have a parent.');
        const seat = await db.companyMember.findFirst({
          where: { userId: user.id, status: 'ACTIVE' }, select: { id: true },
        });
        if (!seat) throw new ForbiddenException('Complete your first company setup before adding a page.');
      }
      const data = await this.details(db, dto, dto.kind);
      const company = await db.company.create({ data: { name: data.companyName } });
      const profile = await db.employerProfile.create({
        data: {
          ...data, companyId: company.id, jobTitle: '', companyBenefits: [], companyLocations: [],
          visibility: 'public', showJobs: false,
        },
      });
      await db.companyPageManagement.create({
        data: { companyId: company.id, ownerId: showcase ? null : user.id, parentCompanyId: dto.parentCompanyId ?? null },
      });
      if (user.firstName !== dto.firstName.trim() || user.lastName !== dto.lastName.trim()) {
        await db.user.update({
          where: { id: user.id }, data: { firstName: dto.firstName.trim(), lastName: dto.lastName.trim() },
        });
      }
      return asPage(await db.company.update({
        where: { id: company.id }, data: { pageId: profile.id }, select: pageSelect,
      }));
    });
    const name = dto.firstName.trim() + ' ' + dto.lastName.trim();
    await this.audit.record({
      companyId: page.parentCompanyId || page.companyId, actor: { id: user.id, name }, category: 'COMPANY',
      action: 'Created page', entityType: 'company', entityId: page.companyId, entityName: page.profile.companyName,
      summary: name + ' created the page and confirmed their authority to represent ' + page.profile.companyName + '.',
    });
    return page;
  }

  private async modify(user: User, id: string, action: string,
    data: (db: DB, page: ReturnType<typeof asPage>) => Promise<Prisma.EmployerProfileUpdateInput>) {
    const updated = await this.save(async (db) => {
      const page = await this.requirePage(db, user.id, id, true);
      const changes = await data(db, page);
      return asPage(await db.company.update({
        where: { id, deactivatedAt: null, AND: [permissions(user.id)] },
        data: {
          ...(typeof changes.companyName === 'string' && { name: changes.companyName }),
          page: { update: changes },
        }, select: pageSelect,
      }));
    });
    const name = personName(user, 'Someone');
    await this.audit.record({
      companyId: updated.parentCompanyId || id, actor: { id: user.id, name }, category: 'COMPANY',
      action, entityType: 'company', entityId: id, entityName: updated.profile.companyName,
      summary: name + ' ' + action.toLowerCase() + ' for ' + updated.profile.companyName + '.',
    });
    return updated;
  }

  edit(user: User, id: string, dto: PageDetailsDto) {
    return this.modify(user, id, 'Updated page details', (db, page) => this.details(db, dto, page.kind, page.profile));
  }

  visibility(user: User, id: string, dto: PageVisibilityDto) {
    return this.modify(user, id, 'Set visibility to ' + dto.visibility, async () => ({ visibility: dto.visibility }));
  }

  async logo(user: User, id: string, file: Express.Multer.File) {
    const page = await this.requirePage(this.prisma, user.id, id, true);
    const path = 'logos/' + id + '-' + randomUUID() + '.' + file.mimetype.split('/')[1];
    const url = await this.storage.uploadPublicFile(path, file.buffer, file.mimetype);
    try {
      const updated = await this.modify(user, id, 'Changed logo', async () => ({ companyLogo: url }));
      const old = this.storage.pathFromPublicUrl(page.profile.companyLogo);
      if (old?.startsWith('logos/' + id + '-')) await this.storage.deletePublicFile(old).catch(() => {});
      return updated;
    } catch (error) {
      await this.storage.deletePublicFile(path).catch(() => {});
      throw error;
    }
  }
}
