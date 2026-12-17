import claro from '../assets/logo.png';
import escuro from '../assets/logo-escuro.png';

// Logo completa: a versão escura troca o texto preto por off-white no tema escuro (ver .logo-escuro no CSS).
export default function Logo({ className = '', alt = '' }) {
  return (
    <>
      <img className={`${className} logo-claro`} src={claro} alt={alt} />
      <img className={`${className} logo-escuro`} src={escuro} alt="" aria-hidden="true" />
    </>
  );
}
