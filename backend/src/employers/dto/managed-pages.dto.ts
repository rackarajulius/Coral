import { Equals, IsIn, IsOptional, IsString, IsUrl, IsUUID, Length, MaxLength } from 'class-validator';
import { COMPANY_SIZES, COMPANY_TYPES } from '../../company/company-facts';

export type PageKind = 'COMPANY' | 'SHOWCASE' | 'EDUCATIONAL';

export class PageDetailsDto {
  @IsString() @Length(2, 200) companyName: string;
  @IsString() @Length(1, 100) industry: string;
  @IsOptional() @IsIn(COMPANY_SIZES) companySize?: string;
  @IsOptional() @IsIn(COMPANY_TYPES) companyType?: string;
  @IsOptional() @IsString() @MaxLength(120) pageSlug?: string;
  @IsOptional() @IsString() @MaxLength(200) headquarters?: string;
  @IsOptional() @IsString() @MaxLength(160) tagline?: string;
  @IsOptional() @IsString() @MaxLength(4000) companyDescription?: string;
  @IsOptional() @MaxLength(300)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, disallow_auth: true })
  companyWebsite?: string;
}

export class CreatePageDto extends PageDetailsDto {
  @IsIn(['COMPANY', 'SHOWCASE', 'EDUCATIONAL']) kind: PageKind;
  @IsOptional() @IsUUID() parentCompanyId?: string;
  @IsString() @Length(1, 100) firstName: string;
  @IsString() @Length(1, 100) lastName: string;
  // Keep implicit type conversion from turning the string "false" into true.
  @Equals(true) authorizedRepresentative: unknown;
}

export class PageVisibilityDto {
  @IsIn(['public', 'private']) visibility: 'public' | 'private';
}
