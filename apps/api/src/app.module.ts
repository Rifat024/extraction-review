import { Module } from '@nestjs/common';
import { CommonsModule } from './commons/commons.module';
import { SecurityModule } from './commons/security/security.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { HealthModule } from './modules/health/health.module';
import { ValuesModule } from './modules/values/values.module';

@Module({ imports: [CommonsModule, SecurityModule, HealthModule, DocumentsModule, ValuesModule] })
export class AppModule {}
