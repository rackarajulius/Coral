import {
  Body, Controller, FileTypeValidator, Get, MaxFileSizeValidator, Param, ParseFilePipe,
  Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { User } from '../common/types/user.types';
import { CreatePageDto, PageDetailsDto, PageVisibilityDto } from './dto/managed-pages.dto';
import { ManagedPagesService } from './managed-pages.service';

@Controller('employers/pages')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.EMPLOYER, UserRole.ADMIN, UserRole.JOB_SEEKER)
export class ManagedPagesController {
  constructor(private readonly pages: ManagedPagesService) {}

  @Get()
  async list(@CurrentUser() user: User) {
    return { success: true, data: await this.pages.list(user.id) };
  }

  @Get('address')
  async address(@CurrentUser() user: User, @Query('slug') slug: string, @Query('companyId') id?: string) {
    return { success: true, data: await this.pages.address(user.id, slug, id) };
  }

  @Post()
  async create(@CurrentUser() user: User, @Body() dto: CreatePageDto) {
    return { success: true, data: await this.pages.create(user, dto) };
  }

  @Patch(':id')
  async edit(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: PageDetailsDto) {
    return { success: true, data: await this.pages.edit(user, id, dto) };
  }

  @Patch(':id/visibility')
  async visibility(@CurrentUser() user: User, @Param('id') id: string, @Body() dto: PageVisibilityDto) {
    return { success: true, data: await this.pages.visibility(user, id, dto) };
  }

  @Post(':id/logo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async logo(
    @CurrentUser() user: User, @Param('id') id: string,
    @UploadedFile(new ParseFilePipe({ validators: [
      new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
      new FileTypeValidator({ fileType: /^image\/(png|jpe?g|webp)$/ }),
    ] })) file: Express.Multer.File,
  ) {
    return { success: true, data: await this.pages.logo(user, id, file) };
  }
}
