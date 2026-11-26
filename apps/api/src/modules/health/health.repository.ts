import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../commons/prisma.service';

@Injectable()
export class HealthRepository {
  constructor(private readonly prisma: PrismaService) {}

  async ping(): Promise<void> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (err: any) {
      throw new Error(`database ping failed: ${err?.message}`);
    }
  }
}
