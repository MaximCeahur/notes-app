import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const trustedProxyHops = process.env.TRUST_PROXY;
  if (trustedProxyHops === '1' || trustedProxyHops === '2') {
    app.set('trust proxy', Number(trustedProxyHops));
  }
  app.setGlobalPrefix('api');
  await app.listen(3000);
  console.log('API pornit pe portul 3000');
}

bootstrap();
